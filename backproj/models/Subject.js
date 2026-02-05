const mongoose = require('mongoose');

const subjectSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true
  },
  subjectCode: {             // ✅ ADD THIS LINE
    type: String,
    required: true
  },
  classId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Class',
    required: true // optional but recommended to ensure a subject is always linked to a class
  }
});

module.exports = mongoose.model('Subject', subjectSchema);
