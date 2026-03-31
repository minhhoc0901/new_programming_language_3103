const express = require("express");
const router = express.Router();
const messageController = require("../controllers/messages");
const { CheckLogin } = require("../utils/authHandler");
const { uploadFile } = require("../utils/uploadHandler");

// get "/" - lấy message cuối cùng của mỗi user mà user hiện tại nhắn tin hoặc ngược lại
router.get("/", CheckLogin, async function (req, res) {
    try {
        const result = await messageController.getLastMessages(req.user._id);
        res.send(result);
    } catch (error) {
        res.status(500).send({ message: error.message });
    }
});

// get"/userID" - ( lấy toàn toàn bộ message from: user hiện tại, to :userID và from: userID và to:user hiện tại )
router.get("/:userID", CheckLogin, async function (req, res) {
    try {
        const result = await messageController.getMessagesBetweenUsers(
            req.user._id,
            req.params.userID
        );
        res.send(result);
    } catch (error) {
        res.status(500).send({ message: error.message });
    }
});

// post: post nội dung
router.post("/", CheckLogin, uploadFile.single("file"), async function (req, res) {
    try {
        const { to, text } = req.body;
        let messageData = {
            from: req.user._id,
            to: to,
            messageContent: {}
        };

        if (req.file) {
            messageData.messageContent.type = "file";
            messageData.messageContent.text = req.file.path;
        } else {
            messageData.messageContent.type = "text";
            messageData.messageContent.text = text;
        }

        const result = await messageController.createMessage(messageData);
        res.send(result);
    } catch (error) {
        res.status(500).send({ message: error.message });
    }
});

module.exports = router;
