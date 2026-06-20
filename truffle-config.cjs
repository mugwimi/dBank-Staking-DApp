require('dotenv').config();
const path = require('path');
const HDWalletProvider = require('@truffle/hdwallet-provider');

module.exports = {
  networks: {
    development: {
      host: "127.0.0.1",
      port: 7545,
      network_id: "*" 
    },
    sepolia: {
      provider: () => {
        if (!process.env.MNEMONIC || !process.env.INFURA_API_KEY) {
          throw new Error("\n\n❌ ERROR: Missing environment variables inside your root .env file!\n");
        }
        
        const rpcUrl = process.env.INFURA_API_KEY.startsWith('http') 
          ? process.env.INFURA_API_KEY 
          : `https://sepolia.infura.io/v3/${process.env.INFURA_API_KEY}`;

        return new HDWalletProvider({
          mnemonic: { phrase: process.env.MNEMONIC },
          providerOrUrl: rpcUrl,
          networkCheckTimeout: 4000000,
          pollingInterval: 30000,       
          disableVisuals: true          
        });
      },
      network_id: 11155111,
      // 📉 Bottomed out thresholds to match your remaining 0.0062 ETH profile balance:
      gas: 300000,            
      gasPrice: 12000000000,  // 12 Gwei base fee floor
      confirmations: 1,       
      timeoutBlocks: 1000,    
      networkCheckTimeout: 4000000, 
      skipDryRun: true
    },
  },

  contracts_directory: './contracts/',
  contracts_build_directory: path.join(__dirname, "src/abis"),

  compilers: {
    solc: {
      version: "0.8.20",          
      settings: {
        optimizer: {
          enabled: true,
          runs: 200
        }
      }
    }
  }
};