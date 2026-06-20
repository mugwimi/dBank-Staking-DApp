// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract Token is ERC20 {
    address public minter;

    event MinterChanged(address indexed from, address to);

    constructor() ERC20("Decentralised Bank Currency", "DBC") {
        minter = msg.sender;
    }

    function passMinterRole(address dbank) public returns (bool) {
        require(msg.sender == minter, "Error: msg.sender does not have minter role");
        address oldMinter = minter;
        minter = dbank;

        emit MinterChanged(oldMinter, dbank);
        return true;
    }

    function mint(address account, uint256 amount) public {
        require(msg.sender == minter, "Error: msg.sender does not have minter role");
        _mint(account, amount);
    }
}