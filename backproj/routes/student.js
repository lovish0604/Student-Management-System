const express = require('express');
const bcrypt = require('bcryptjs');
const router = express.Router();
const Student = require('../models/Student');
const Circular = require('../models/Circular'); // Assuming a model for Circular exists
const multer = require('multer');
const path = require('path');
const Attendance = require('../models/Attendance');  // Assuming models are in a models folder
const Subject = require('../models/Subject');
const Marks = require('../models/Mark');
// GET login form
router.get('/login', (req, res) => {
  res.render('student/login', { error: null });
});

// POST login logic (compare plain text password)
router.post('/login', async (req, res) => {
  const { rollno, password } = req.body;

  try {
    // Find student by rollno
    const student = await Student.findOne({ rollno });

    // If student not found
    if (!student) {
      return res.render('student/login', { error: 'Invalid Roll No.' });
    }

    // Compare the entered password with the plain text password stored in the database
    if (student.password !== password) {
      return res.render('student/login', { error: 'Incorrect password' });
    }

    // If login is successful, set a session (for authentication)
    req.session.studentId = student._id;
    req.session.rollno = student.rollno;

    // Redirect to student dashboard
    res.redirect('/student/dashboard');

  } catch (err) {
    console.error(err);
    res.render('student/login', { error: 'Something went wrong' });
  }
});
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, 'public/uploads/');  // Save the uploaded files in the 'public/uploads' folder
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));  // Give a unique name to each file
  }
});

const upload = multer({ storage: storage });
router.get('/dashboard', async (req, res) => {
  // Ensure the student is logged in
  if (!req.session.studentId) {
    return res.redirect('/student/login');
  }

  try {
    // Fetch circulars, including PDF paths
    const circulars = await Circular.find().sort({ date: -1 });

    // The document field should only have the relative path, not the full URL
    circulars.forEach(circular => {
      circular.document = '/uploads/' + circular.document.split('/uploads/')[1]; // Ensures only the relative part
    });

    res.render('student/dashboard', {
      student: req.session,
      circulars,
      error: null
    });
  } catch (err) {
    console.error(err);
    res.render('student/dashboard', {
      student: req.session,
      error: 'Something went wrong while fetching circulars.'
    });
  }
});
router.post('/circulars', upload.single('document'), async (req, res) => {
  if (!req.file) {
    return res.status(400).send('No file uploaded.');
  }

  const { title, description } = req.body;
  const documentPath = '/uploads/' + req.file.filename;  // Path accessible via browser

  const circular = new Circular({
    title,
    description,
    document: documentPath  // Store the relative path for later use
  });

  await circular.save();
  res.sendStatus(200);  // Send a success response
});

// Logout route
router.get('/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      return res.status(500).send('Failed to log out');
    }
    res.redirect('/student/login');
  });
});
router.get('/attendance', async (req, res) => {
  try {
    const studentId = req.session.studentId;  // Ensure student ID is coming from session

    // Fetch attendance data (without population since subject is a string)
    const attendanceData = await Attendance.find({ studentId });

    // If no attendance data is found, handle it gracefully
    if (!attendanceData || attendanceData.length === 0) {
      return res.render('student/attendance', { attendanceStats: [], error: 'No attendance data found' });
    }

    // Manually aggregate attendance stats per subject
    const attendanceStats = attendanceData.reduce((stats, attendance) => {
      const subject = attendance.subject;  // This is the subject string, not an ObjectId
      const status = attendance.status;

      // If stats for this subject doesn't exist, initialize it
      if (!stats[subject]) {
        stats[subject] = { attended: 0, total: 0 };
      }

      stats[subject].total++;  // Increase total classes for this subject
      if (status === 'Present') {
        stats[subject].attended++;  // Increase attended classes if present
      }

      return stats;
    }, {});

    // Convert the aggregated stats into an array for rendering
    const statsArray = Object.keys(attendanceStats).map(subjectName => {
      const { attended, total } = attendanceStats[subjectName];
      const percentage = ((attended / total) * 100).toFixed(2);
      return { subject: subjectName, attended, total, percentage };
    });

    // Check if the statsArray is empty or not
    const error = statsArray.length === 0 ? 'No attendance data available for your subjects.' : null;

    // Render the attendance page with stats or an error if no data is available
    res.render('student/attendance', { attendanceStats: statsArray, error });

  } catch (error) {
    console.error(error);
    res.status(500).send('Error fetching attendance data');
  }
});router.get('/marks', async (req, res) => {
  try {
    const studentId = req.session.studentId;  // Ensure student ID is coming from session

    // Fetch marks data for the student
    const marksData = await Marks.find({ studentId })
                                 .populate('subject')
                                 .select('marks outOf type subject date'); // Selecting relevant fields

    // If no marks data is found, handle it gracefully
    if (!marksData || marksData.length === 0) {
      return res.render('student/marks', { marksStats: [], error: 'No marks data found' });
    }

    // Manually aggregate marks stats per subject
    const marksStats = marksData.reduce((stats, mark) => {
      const subjectName = mark.subject;  // Accessing the subject name
      const totalMarks = mark.outOf;
      const marksGiven = mark.marks;
      const examType = mark.type;  // Get the exam type (Midterm, Endterm, etc.)
      const examDate = mark.date;  // Get the exam date

      // Initialize stats if it doesn't exist for the subject
      if (!stats[subjectName]) {
        stats[subjectName] = { 
          exams: []  // Array to store individual exam results
        };
      }

      // Calculate the percentage for this specific exam
      const examPercentage = ((marksGiven / totalMarks) * 100).toFixed(2);

      // Add the individual exam result to the exams array
      stats[subjectName].exams.push({
        marksGiven,
        totalMarks,
        examType,
        examDate,
        examPercentage // Add exam percentage to the result
      });

      return stats;
    }, {});

    // Convert the aggregated stats into an array for rendering
    const statsArray = Object.keys(marksStats).map(subjectName => {
      const { exams } = marksStats[subjectName];

      // Calculate the total marks given and the total maximum marks across all exams for this subject
      const totalMarksGiven = exams.reduce((acc, exam) => acc + exam.marksGiven, 0);
      const totalOutOf = exams.reduce((acc, exam) => acc + exam.totalMarks, 0);

      // Calculate the overall percentage for all exams in the subject
      const overallPercentage = ((totalMarksGiven / totalOutOf) * 100).toFixed(2);

      return { 
        subject: subjectName, 
        exams,  // Array of exams for this subject
        totalMarksGiven,  // Total marks given across all exams
        totalOutOf,  // Total out of across all exams
        overallPercentage,  // Overall percentage for the subject (all exams)
      };
    });

    // Check if the statsArray is empty or not
    const error = statsArray.length === 0 ? 'No marks data available for your subjects.' : null;

    // Render the marks page with stats or an error if no data is available
    res.render('student/marks', { marksStats: statsArray, error });

  } catch (error) {
    console.error(error);
    res.status(500).send('Error fetching marks data');
  }
});


module.exports = router;
