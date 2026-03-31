var express = require("express");
var router = express.Router();
let { CreateUserValidator, validationResult } = require('../utils/validatorHandler')
let userModel = require("../schemas/users");
let userController = require('../controllers/users')
let { CheckLogin, CheckRole } = require('../utils/authHandler')
let { uploadExcel } = require('../utils/uploadHandler')
let exceljs = require('exceljs')
let path = require('path')
let fs = require('fs')
let crypto = require('crypto')
let roleModel = require('../schemas/roles')
let { sendWelcomeMail } = require('../utils/mailHandler')
let mongoose = require('mongoose');


router.get("/", CheckLogin, CheckRole("ADMIN", "MODERATOR"), async function (req, res, next) {
  let users = await userModel
    .find({ isDeleted: false })
    .populate({
      path: 'role',
      select: 'name'
    })
  res.send(users);
});

router.get("/:id", CheckLogin, CheckRole("ADMIN"), async function (req, res, next) {
  try {
    let result = await userModel
      .find({ _id: req.params.id, isDeleted: false })
    if (result.length > 0) {
      res.send(result);
    }
    else {
      res.status(404).send({ message: "id not found" });
    }
  } catch (error) {
    res.status(404).send({ message: "id not found" });
  }
});

router.post("/", CreateUserValidator, validationResult, async function (req, res, next) {
  try {
    let newItem = await userController.CreateAnUser(
      req.body.username, req.body.password, req.body.email, req.body.role
    )
    res.send(newItem);
  } catch (err) {
    res.status(400).send({ message: err.message });
  }
});

router.put("/:id", async function (req, res, next) {
  try {
    let id = req.params.id;
    let updatedItem = await
      userModel.findByIdAndUpdate(id, req.body, { new: true });

    if (!updatedItem) return res.status(404).send({ message: "id not found" });

    let populated = await userModel
      .findById(updatedItem._id)
    res.send(populated);
  } catch (err) {
    res.status(400).send({ message: err.message });
  }
});

router.delete("/:id", async function (req, res, next) {
  try {
    let id = req.params.id;
    let updatedItem = await userModel.findByIdAndUpdate(
      id,
      { isDeleted: true },
      { new: true }
    );
    if (!updatedItem) {
      return res.status(404).send({ message: "id not found" });
    }
    res.send(updatedItem);
  } catch (err) {
    res.status(400).send({ message: err.message });
  }
});

router.post('/import', uploadExcel.single('file'), async function (req, res, next) {
  if (!req.file) {
    return res.send({ message: "File khong duoc rong" });
  }

  try {
    let workBook = new exceljs.Workbook();
    let filePath = path.join(__dirname, '../uploads', req.file.filename);
    await workBook.xlsx.readFile(filePath);
    let worksheet = workBook.worksheets[0];

    let userRole = await roleModel.findOne({ name: { $regex: /^user$/i } });
    if (!userRole) {
      userRole = new roleModel({ name: 'USER' });
      await userRole.save();
    }

    let result = [];
    let existingUsernames = (await userModel.find({})).map(u => u.username);
    let existingEmails = (await userModel.find({})).map(u => u.email);

    let pendingEmails = []; // Accumulate emails to send in batches

    for (let index = 2; index <= worksheet.rowCount; index++) {
      let row = worksheet.getRow(index);
      let username = row.getCell(1).value;
      let email = row.getCell(2).value;

      // Extract value if it is an object (e.g. from a formula or rich text)
      if (username && typeof username === 'object') {
        username = username.result !== undefined ? username.result : (username.text || String(username));
      }
      if (email && typeof email === 'object') {
        email = email.result !== undefined ? email.result : (email.text || String(email));
      }

      // Skip empty rows
      if (!username && !email) continue;
      // Trim if string
      if (typeof username === 'string') username = username.trim();
      if (typeof email === 'string') email = email.trim();

      let errorsRow = [];
      if (existingUsernames.includes(username)) errorsRow.push("Username " + username + " da ton tai");
      if (existingEmails.includes(email)) errorsRow.push("Email " + email + " da ton tai");

      if (errorsRow.length > 0) {
        result.push({ success: false, data: errorsRow });
        continue;
      }

      let password = crypto.randomBytes(8).toString('hex');

      let dbSuccess = false;
      let session = await mongoose.startSession();
      session.startTransaction();
      try {
        let newUser = await userController.CreateAnUser(
          username, password, email, userRole._id, session
        );
        await session.commitTransaction();
        await session.endSession();

        existingUsernames.push(username);
        existingEmails.push(email);

        result.push({ success: true, data: { username, email } });
        dbSuccess = true;
      } catch (error) {
        await session.abortTransaction();
        await session.endSession();
        result.push({ success: false, data: error.message });
      }

      if (dbSuccess) {
        pendingEmails.push({ email, username, password });
        // Send in batches of 50
        if (pendingEmails.length >= 50) {
          try {
            await Promise.all(pendingEmails.map(u => sendWelcomeMail(u.email, u.username, u.password)));
          } catch (mailErr) {
            console.error("Mail error:", mailErr.message);
          }
          pendingEmails = [];
        }
      }
    }

    // Send any remaining emails
    if (pendingEmails.length > 0) {
      try {
        await Promise.all(pendingEmails.map(u => sendWelcomeMail(u.email, u.username, u.password)));
      } catch (mailErr) {
        console.error("Mail error:", mailErr.message);
      }
    }

    fs.unlinkSync(filePath);

    result = result.map((r, index) => {
      if (r.success) {
        return { [index + 1]: r.data };
      } else {
        return { [index + 1]: Array.isArray(r.data) ? r.data.join(', ') : r.data };
      }
    });

    res.send(result);
  } catch (err) {
    res.status(500).send({ message: err.message });
  }
});

module.exports = router;