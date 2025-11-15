const mongoose = require('mongoose');
const VerificationToken = require('./models/VerificationToken');

async function queryResetToken() {
  try {
    await mongoose.connect('mongodb://localhost:27017/medlink', {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });
    console.log('Connected to MongoDB');

    const tokenDoc = await VerificationToken.findOne({
      userId: '6917c00fb3dd864ef4a6e6ac',
      type: 'password_reset',
      used: false,
    });

    if (tokenDoc) {
      console.log('Reset Token:', tokenDoc.token);
    } else {
      console.log('No valid reset token found');
    }

    await mongoose.disconnect();
  } catch (error) {
    console.error('Error:', error);
  }
}

queryResetToken();
