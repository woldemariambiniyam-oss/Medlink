const mongoose = require('mongoose');
const VerificationToken = require('./models/VerificationToken');

async function queryToken() {
  try {
    await mongoose.connect('mongodb://localhost:27017/medlink', {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });
    console.log('Connected to MongoDB');

    const tokenDoc = await VerificationToken.findOne({
      userId: '6917c00fb3dd864ef4a6e6ac',
      type: 'email_verification',
      used: false,
    });

    if (tokenDoc) {
      console.log('Verification Token:', tokenDoc.token);
    } else {
      console.log('No valid verification token found');
    }

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error);
  }
}

queryToken();
