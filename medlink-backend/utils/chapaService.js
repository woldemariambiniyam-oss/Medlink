const axios = require('axios');

class ChapaService {
  constructor() {
    this.baseURL = process.env.CHAPA_BASE_URL || 'https://api.chapa.co/v1';
    this.secretKey = process.env.CHAPA_SECRET_KEY;
    this.publicKey = process.env.CHAPA_PUBLIC_KEY;

    if (!this.secretKey) {
      console.warn('CHAPA_SECRET_KEY not found. Payment services will be disabled.');
      this.disabled = true;
      return;
    }

    this.client = axios.create({
      baseURL: this.baseURL,
      headers: {
        'Authorization': `Bearer ${this.secretKey}`,
        'Content-Type': 'application/json',
      },
    });
  }

  // Initialize payment
  async initializePayment(paymentData) {
    if (this.disabled) {
      return {
        success: false,
        error: 'Payment services are disabled (CHAPA_SECRET_KEY not configured)',
      };
    }

    try {
      const payload = {
        amount: paymentData.amount,
        currency: paymentData.currency || 'ETB',
        email: paymentData.email,
        first_name: paymentData.firstName,
        last_name: paymentData.lastName,
        phone_number: paymentData.phoneNumber,
        tx_ref: paymentData.txRef,
        callback_url: paymentData.callbackUrl,
        return_url: paymentData.returnUrl,
        customization: {
          title: paymentData.title || 'Medlink Payment',
          description: paymentData.description || 'Payment for medical services',
        },
        meta: paymentData.meta || {},
      };

      const response = await this.client.post('/transaction/initialize', payload);

      return {
        success: true,
        data: response.data,
      };
    } catch (error) {
      console.error('Chapa payment initialization error:', error.response?.data || error.message);
      return {
        success: false,
        error: error.response?.data?.message || error.message,
      };
    }
  }

  // Verify payment
  async verifyPayment(txRef) {
    try {
      const response = await this.client.get(`/transaction/verify/${txRef}`);

      return {
        success: true,
        data: response.data,
      };
    } catch (error) {
      console.error('Chapa payment verification error:', error.response?.data || error.message);
      return {
        success: false,
        error: error.response?.data?.message || error.message,
      };
    }
  }

  // Get banks for bank transfer
  async getBanks() {
    try {
      const response = await this.client.get('/banks');

      return {
        success: true,
        data: response.data,
      };
    } catch (error) {
      console.error('Chapa get banks error:', error.response?.data || error.message);
      return {
        success: false,
        error: error.response?.data?.message || error.message,
      };
    }
  }

  // Create bank transfer
  async createBankTransfer(transferData) {
    try {
      const payload = {
        account_name: transferData.accountName,
        account_number: transferData.accountNumber,
        amount: transferData.amount,
        currency: transferData.currency || 'ETB',
        bank_code: transferData.bankCode,
        reference: transferData.reference,
        reason: transferData.reason || 'Medlink Payment',
      };

      const response = await this.client.post('/transfers', payload);

      return {
        success: true,
        data: response.data,
      };
    } catch (error) {
      console.error('Chapa bank transfer error:', error.response?.data || error.message);
      return {
        success: false,
        error: error.response?.data?.message || error.message,
      };
    }
  }

  // Get transfer status
  async getTransferStatus(transferId) {
    try {
      const response = await this.client.get(`/transfers/${transferId}`);

      return {
        success: true,
        data: response.data,
      };
    } catch (error) {
      console.error('Chapa transfer status error:', error.response?.data || error.message);
      return {
        success: false,
        error: error.response?.data?.message || error.message,
      };
    }
  }

  // Create subaccount for doctors/pharmacies
  async createSubaccount(subaccountData) {
    try {
      const payload = {
        business_name: subaccountData.businessName,
        account_name: subaccountData.accountName,
        account_number: subaccountData.accountNumber,
        bank_code: subaccountData.bankCode,
        split_type: subaccountData.splitType || 'percentage',
        split_value: subaccountData.splitValue,
      };

      const response = await this.client.post('/subaccounts', payload);

      return {
        success: true,
        data: response.data,
      };
    } catch (error) {
      console.error('Chapa subaccount creation error:', error.response?.data || error.message);
      return {
        success: false,
        error: error.response?.data?.message || error.message,
      };
    }
  }

  // Get subaccount
  async getSubaccount(subaccountId) {
    try {
      const response = await this.client.get(`/subaccounts/${subaccountId}`);

      return {
        success: true,
        data: response.data,
      };
    } catch (error) {
      console.error('Chapa get subaccount error:', error.response?.data || error.message);
      return {
        success: false,
        error: error.response?.data?.message || error.message,
      };
    }
  }

  // Generate transaction reference
  generateTxRef(prefix = 'MED') {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  // Calculate fees (Chapa fees)
  calculateFees(amount) {
    // Chapa charges 1.5% + 1 ETB for transactions
    const percentageFee = amount * 0.015;
    const fixedFee = 1;
    const totalFee = percentageFee + fixedFee;

    return {
      percentageFee,
      fixedFee,
      totalFee,
      netAmount: amount - totalFee,
    };
  }
}

module.exports = new ChapaService();
