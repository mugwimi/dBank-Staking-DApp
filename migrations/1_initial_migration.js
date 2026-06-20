const Migrations = artifacts.require("Migrations");

module.exports = function (deployer) {
  // Deploy the deployment sequence tracker contract
  deployer.deploy(Migrations);
};