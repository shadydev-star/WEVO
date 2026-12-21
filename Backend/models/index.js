// src/models/index.js
const ReadReceipt = require("./ReadReceipt");
module.exports = {
  User: require("./User"),
  Transaction: require("./Transaction"),
  PendingDeposit: require("./PendingDeposit"),
  Follow:       require("./Follow"),
  Post:         require("./Post"),
  Transaction:  require("./Transaction"),
  Server:       require("./Server"),
  Game:         require("./Game"),
  Message:      require("./Message"),
  Report:       require("./Report"),
  Notification: require("./Notification"),
  Badge:        require("./Badge"),
  Ad:           require("./Ad"),
  Ready:        require("./Ready"),
  AuditLog:     require("./AuditLog"),
  ReadReceipt
};
