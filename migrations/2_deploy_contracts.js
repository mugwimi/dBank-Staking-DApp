const Token = artifacts.require("Token");
const dBank = artifacts.require("dBank");

// 💡 Pass 'network' and 'accounts' array into the module wrapper parameters
module.exports = async function (deployer, network, accounts) {
  const deployerAccount = accounts[0];

  // 1. Deploy the Token Contract first
  await deployer.deploy(Token);
  const tokenInstance = await Token.deployed();
  console.log(`\n🪙 Token contract successfully deployed to: ${tokenInstance.address}`);

  // 2. Deploy the dBank Contract, passing the Token's address as a constructor argument
  await deployer.deploy(dBank, tokenInstance.address);
  const dBankInstance = await dBank.deployed();
  console.log(`🏦 dBank contract successfully deployed to: ${dBankInstance.address}`);

  // 3. Automatically pass the Minter Role from the deployer address over to the dBank contract
  console.log("⚙️ Passing governance minter role from deployer to the banking vault...");
  
  // 🛠️ FIX: Explicitly send the transaction from the deploying account wallet
  await tokenInstance.passMinterRole(dBankInstance.address, { from: deployerAccount });
  
  console.log("✅ Minter role securely bound to dBank contract control structure.\n");
};