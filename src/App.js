import React, { useState, useEffect } from 'react';
import Web3 from 'web3';
import './App.css';

// Import auto-generated JSON ABIs built during your migration
import TokenABI from './abis/Token.json';
import dBankABI from './abis/dBank.json';

function App() {
  const [account, setAccount] = useState('');
  const [web3, setWeb3] = useState(null);
  const [dbankContract, setDbankContract] = useState(null);
  const [tokenContract, setTokenContract] = useState(null);
  
  // App State Balances
  const [ethBalance, setEthBalance] = useState('0');
  const [stakedBalance, setStakedBalance] = useState('0');
  const [dbcBalance, setDbcBalance] = useState('0');
  const [depositAmount, setDepositAmount] = useState('');

  // App Theme, Live Ticker, and History Tracking States
  const [isDarkMode, setIsDarkMode] = useState(true);
  const [eventHistory, setEventHistory] = useState([]);
  const [depositTimestamp, setDepositTimestamp] = useState(0);
  const [pendingRewards, setPendingRewards] = useState('0');
  const [historyLoading, setHistoryLoading] = useState(false);  // new

  useEffect(() => {
    loadBlockchainData();
  }, []);

  // ⏱️ Live Reward Ticker Engine (Tracks Time Passage in Real-Time)
  useEffect(() => {
    if (parseFloat(stakedBalance) === 0 || depositTimestamp === 0) {
      setPendingRewards('0');
      return;
    }

    const timer = setInterval(() => {
      const now = Math.floor(Date.now() / 1000);
      const secondsPassed = now - depositTimestamp;

      if (secondsPassed > 0) {
        const apyPerSecond = 0.3166 / 31536000; 
        const principal = parseFloat(stakedBalance);
        const earned = principal * apyPerSecond * secondsPassed;
        setPendingRewards(earned.toFixed(8));
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [stakedBalance, depositTimestamp]);

  async function loadBlockchainData() {
    if (window.ethereum) {
      const web3Instance = new Web3(window.ethereum);
      setWeb3(web3Instance);
      
      try {
        const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
        setAccount(accounts[0]);

        const balance = await web3Instance.eth.getBalance(accounts[0]);
        setEthBalance(web3Instance.utils.fromWei(balance, 'ether'));

        const SEPOLIA_NETWORK_ID = 11155111;
        const networkId = await web3Instance.eth.net.getId();
        
        console.log("=== Network Detection Debugging ===");
        console.log("Your MetaMask is currently connected to Network ID:", networkId);

        // Token contract
        let tokenAddress;
        if (TokenABI.networks[networkId]) {
          tokenAddress = TokenABI.networks[networkId].address;
        } else if (TokenABI.networks[SEPOLIA_NETWORK_ID]) {
          tokenAddress = TokenABI.networks[SEPOLIA_NETWORK_ID].address;
        }

        if (tokenAddress) {
          const tokenInstance = new web3Instance.eth.Contract(TokenABI.abi, tokenAddress);
          setTokenContract(tokenInstance);
          let tokenBal = await tokenInstance.methods.balanceOf(accounts[0]).call();
          setDbcBalance(web3Instance.utils.fromWei(tokenBal, 'ether'));
        }

        // dBank contract
        let dbankAddress;
        if (dBankABI.networks[networkId]) {
          dbankAddress = dBankABI.networks[networkId].address;
        } else if (dBankABI.networks[SEPOLIA_NETWORK_ID]) {
          dbankAddress = dBankABI.networks[SEPOLIA_NETWORK_ID].address;
        }

        if (dbankAddress) {
          console.log("Connecting dBank frontend engine instance to address:", dbankAddress);
          const dbankInstance = new web3Instance.eth.Contract(dBankABI.abi, dbankAddress);
          setDbankContract(dbankInstance);
          
          // Fetch user staking details from Pool 0 (Ethereum Vault)
          let stakingBal = await dbankInstance.methods.stakingBalance(0, accounts[0]).call();
          setStakedBalance(web3Instance.utils.fromWei(stakingBal, 'ether'));

          // ✅ CORRECTLY fetch deposit start time from the depositStart mapping
          const depositStartTime = await dbankInstance.methods.depositStart(0, accounts[0]).call();
          setDepositTimestamp(Number(depositStartTime));

          // Load Historical event metrics combined with block timers
          await loadContractEvents(dbankInstance, accounts[0], web3Instance);
        } else {
          console.error("Critical Failure: Could not locate deployment addresses inside your ABI json file structures.");
        }

      } catch (error) {
        console.error("User denied account linkage signature requirements", error);
      }
    } else {
      alert('Please install MetaMask to interact with d_Bank!');
    }
  }

  // 📜 Historical transaction tracker with proper error handling and block range
  async function loadContractEvents(contract, userAddress, web3Instance) {
    setHistoryLoading(true);
    try {
      // 1. Determine the deployment block using the transaction hash from the ABI
      const networkId = await web3Instance.eth.net.getId();
      const deploymentTxHash = dBankABI.networks[networkId]?.transactionHash;
      let fromBlock = 0;
      if (deploymentTxHash) {
        try {
          const receipt = await web3Instance.eth.getTransactionReceipt(deploymentTxHash);
          fromBlock = receipt ? receipt.blockNumber : 0;
          console.log(`✅ Contract deployed at block ${fromBlock}`);
        } catch (err) {
          console.warn('Could not fetch deployment receipt, falling back to fromBlock=0', err);
        }
      }

      const options = { fromBlock: fromBlock, toBlock: 'latest' };
      console.log(`🔍 Fetching events from block ${fromBlock} to latest`);

      let depositEvents = [];
      let withdrawEvents = [];

      // Fetch with explicit error logging (no silent swallow)
      try {
        depositEvents = await contract.getPastEvents('Deposit', options);
      } catch (err) {
        console.error('❌ Failed to fetch Deposit events:', err.message);
        // Fallback: try with a more recent block if error indicates too many results
        if (err.message.includes('query returned more than 10000 results')) {
          console.warn('⚠️ Too many results, retrying from block 4000000...');
          try {
            depositEvents = await contract.getPastEvents('Deposit', { fromBlock: 4000000, toBlock: 'latest' });
          } catch (e2) {
            console.error('Fallback also failed:', e2.message);
          }
        }
      }

      try {
        withdrawEvents = await contract.getPastEvents('Withdraw', options);
      } catch (err) {
        console.error('❌ Failed to fetch Withdraw events:', err.message);
        if (err.message.includes('query returned more than 10000 results')) {
          console.warn('⚠️ Too many results, retrying from block 4000000...');
          try {
            withdrawEvents = await contract.getPastEvents('Withdraw', { fromBlock: 4000000, toBlock: 'latest' });
          } catch (e2) {
            console.error('Fallback also failed:', e2.message);
          }
        }
      }

      console.log("=== d_Bank Event Debugging ===");
      console.log("Connected Wallet Address:", userAddress);
      console.log("Raw Deposit Events Found:", depositEvents.length);
      console.log("Raw Withdraw Events Found:", withdrawEvents.length);

      if (!userAddress) return;
      const targetUser = userAddress.toLowerCase();

      // Helper to extract address from any returnValues shape
      const extractAddress = (values) => {
        const fields = ['user', 'account', 'investor', 'owner', 'from', 'to', 'sender', 'recipient'];
        for (const f of fields) {
          if (values[f]) return values[f];
        }
        // Fallback: try numeric indices (0,1,2) that might be addresses
        for (let i = 0; i < 3; i++) {
          if (values[i] && typeof values[i] === 'string' && values[i].startsWith('0x')) {
            return values[i];
          }
        }
        return null;
      };

      // Parse and filter Deposit events
      const parsedDeposits = [];
      for (const evt of depositEvents) {
        const addr = extractAddress(evt.returnValues);
        if (addr && addr.toLowerCase() === targetUser) {
          const amount = evt.returnValues.amount || evt.returnValues[1] || '0';
          let timestamp = 'Recent Block';
          try {
            const block = await web3Instance.eth.getBlock(evt.blockNumber);
            timestamp = new Date(Number(block.timestamp) * 1000).toLocaleString();
          } catch (_) {}
          parsedDeposits.push({
            type: 'Deposit',
            amount: web3Instance.utils.fromWei(amount, 'ether'),
            txHash: evt.transactionHash,
            block: evt.blockNumber,
            timestamp,
          });
        }
      }

      // Parse and filter Withdraw events
      const parsedWithdraws = [];
      for (const evt of withdrawEvents) {
        const addr = extractAddress(evt.returnValues);
        if (addr && addr.toLowerCase() === targetUser) {
          const amount = evt.returnValues.amount || evt.returnValues[1] || '0';
          let timestamp = 'Recent Block';
          try {
            const block = await web3Instance.eth.getBlock(evt.blockNumber);
            timestamp = new Date(Number(block.timestamp) * 1000).toLocaleString();
          } catch (_) {}
          parsedWithdraws.push({
            type: 'Withdraw',
            amount: web3Instance.utils.fromWei(amount, 'ether'),
            txHash: evt.transactionHash,
            block: evt.blockNumber,
            timestamp,
          });
        }
      }

      // Merge, sort descending by block number
      const fullHistory = [...parsedDeposits, ...parsedWithdraws].sort((a, b) => b.block - a.block);
      console.log("✅ Final Filtered History Array for UI:", fullHistory);
      setEventHistory(fullHistory);

    } catch (err) {
      console.error("❌ Error running history parsing:", err);
    } finally {
      setHistoryLoading(false);
    }
  }

  // Handle Vault Deposits
  async function handleDeposit(e) {
    e.preventDefault();
    if (!dbankContract || !depositAmount) return;

    const valueInWei = web3.utils.toWei(depositAmount, 'ether');
    
    await dbankContract.methods.deposit(0).send({ from: account, value: valueInWei })
      .on('transactionHash', (hash) => {
        setDepositAmount('');
        loadBlockchainData();
      });
  }

  // Handle Vault Withdrawals and Reward Minting
  async function handleWithdraw(e) {
    e.preventDefault();
    if (!dbankContract) return;

    await dbankContract.methods.withdraw(0).send({ from: account })
      .on('transactionHash', (hash) => {
        loadBlockchainData();
      });
  }

  return (
    <div className="app-container" data-theme={isDarkMode ? 'dark' : 'light'}>
      {/* Glassmorphic Navbar */}
      <nav className="navbar">
        <div className="brand">d_Bank // Staking</div>
        <div className="navbar-actions">
          <button className="theme-toggle-btn" onClick={() => setIsDarkMode(!isDarkMode)}>
            {isDarkMode ? '☀️ Light Mode' : '🌙 Dark Mode'}
          </button>
          <div className="wallet-badge">
            {account ? `${account.substring(0, 6)}...${account.substring(account.length - 4)}` : "Not Connected"}
          </div>
        </div>
      </nav>

      {/* Main UI Interface Grid */}
      <div className="dashboard-grid">
        
        {/* Card 1: Wallet Assets */}
        <div className="glass-card">
          <h3>Available Wallet Balance</h3>
          <div className="balance-display">{parseFloat(ethBalance).toFixed(4)} ETH</div>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', margin: 0 }}>
            Governance Holdings: {parseFloat(dbcBalance).toFixed(2)} DBC
          </p>
        </div>

        {/* Card 2: Interactive Staking Pool Vault */}
        <div className="glass-card">
          <h3>Ethereum Vault (Pool #0)</h3>
          <div className="balance-display" style={{ color: '#00f2fe' }}>
            {parseFloat(stakedBalance).toFixed(4)} ETH
          </div>
          <span style={{ fontSize: '0.85rem', color: '#48bb78', fontWeight: '600' }}>🚀 APY Rate: 31.66%</span>
          
          {/* Live Visual Real-Time Time Passage Ticker Box */}
          {parseFloat(stakedBalance) > 0 && (
            <div className="live-reward-ticker">
              <div className="ticker-label">⏳ Accumulating Governance Rewards:</div>
              <div className="ticker-value">{pendingRewards} DBC</div>
            </div>
          )}
          
          <form onSubmit={handleDeposit} className="input-group">
            <input 
              type="number" 
              step="any"
              placeholder="Amount to stake (ETH)" 
              value={depositAmount}
              onChange={(e) => setDepositAmount(e.target.value)}
              required
            />
            <button type="submit" className="btn-primary">Deposit to Vault</button>
          </form>

          {parseFloat(stakedBalance) > 0 && (
            <button onClick={handleWithdraw} className="btn-secondary">
              Withdraw Assets & Collect DBC Rewards
            </button>
          )}
        </div>

      </div>

      {/* Live Activity Tracking Ledger Panel */}
      <div className="glass-card" style={{ marginTop: '2.5rem' }}>
        <h3>Live Activity Tracking Ledger</h3>
        <div className="history-list">
          {historyLoading ? (
            <p style={{ color: 'var(--text-muted)', textAlign: 'center', marginTop: '1.5rem' }}>
              Loading transaction history...
            </p>
          ) : eventHistory.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', textAlign: 'center', marginTop: '1.5rem' }}>
              No transaction history found for this account.
            </p>
          ) : (
            eventHistory.map((tx, idx) => (
              <div key={idx} className="history-item">
                <div className="tx-info">
                  <span className={`tx-type ${tx.type.toLowerCase()}`}>{tx.type.toUpperCase()}</span>
                  <div>
                    <span className="tx-amount">{parseFloat(tx.amount).toFixed(4)} ETH</span>
                    <div className="tx-timestamp">{tx.timestamp}</div>
                  </div>
                </div>
                <a 
                  href={`https://sepolia.etherscan.io/tx/${tx.txHash}`} 
                  target="_blank" 
                  rel="noreferrer" 
                  className="tx-link"
                >
                  {tx.txHash.substring(0, 10)}...↗
                </a>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export default App;