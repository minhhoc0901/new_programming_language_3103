const messageModel = require("../schemas/messages");
const mongoose = require("mongoose");

module.exports = {
    // get"/userID" - lấy toàn bộ message giữa current user và userID
    getMessagesBetweenUsers: async function (userId1, userId2) {
        return await messageModel
            .find({
                $or: [
                    { from: userId1, to: userId2 },
                    { from: userId2, to: userId1 }
                ]
            })
            .sort({ createdAt: 1 });
    },

    // post message
    createMessage: async function (data) {
        const newMessage = new messageModel(data);
        return await newMessage.save();
    },

    // get "/" lấy message cuối cùng của mỗi user
    getLastMessages: async function (currentUserId) {
        // 1. Lấy tất cả tin nhắn có liên quan đến user này (sắp xếp mới nhất trước)
        let messages = await messageModel.find({
            $or: [{ from: currentUserId }, { to: currentUserId }]
        })
            .sort({ createdAt: -1 }) // Tin mới nhất lên đầu
            .populate('from', 'username avatarUrl') // Lấy thông tin người gửi
            .populate('to', 'username avatarUrl');   // Lấy thông tin người nhận

        let lastMessagesMap = {};

        // 2. Duyệt qua danh sách tin nhắn để lọc ra tin cuối cùng của mỗi người
        messages.forEach(msg => {
            // Xác định xem ai là "người kia" trong cuộc hội thoại
            let partner = msg.from._id.toString() === currentUserId.toString()
                ? msg.to
                : msg.from;

            let partnerId = partner._id.toString();

            // Nếu chưa có tin nhắn nào của người này trong Map, thì đây chính là tin mới nhất
            if (!lastMessagesMap[partnerId]) {
                lastMessagesMap[partnerId] = {
                    user: partner,
                    lastMessage: msg
                };
            }
        });

        // 3. Trả về mảng các đối tượng đã lọc
        return Object.values(lastMessagesMap);
    }
};
