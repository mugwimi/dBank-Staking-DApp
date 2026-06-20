// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./Token.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";

contract dBank {
    Token public token;

    struct PoolInfo {
        address tokenAddress;
        string name;
        uint256 poolApyRate;
        uint256 totalStaked;
    }

    PoolInfo[] public pools;

    mapping(uint256 => mapping(address => uint256)) public stakingBalance;
    mapping(uint256 => mapping(address => uint256)) public depositStart;
    mapping(uint256 => mapping(address => bool)) public isStaking;

    event Deposit(address indexed user, uint256 indexed poolId, uint256 amount, uint256 timestamp);
    event Withdraw(address indexed user, uint256 indexed poolId, uint256 amount, uint256 interest, uint256 timestamp);

    constructor(Token _token) {
        token = _token;
        pools.push(PoolInfo(address(0), "Ethereum Vault", 31668000000, 0)); 
        pools.push(PoolInfo(0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238, "USDC Stable-Vault", 15834000000, 0));
    }

    function deposit(uint256 _poolId) public payable {
        require(_poolId < pools.length, "Invalid Pool index ID");
        PoolInfo storage pool = pools[_poolId];
        uint256 depositAmount;

        if (pool.tokenAddress == address(0)) {
            require(msg.value > 0, "Deposit value must be greater than 0");
            depositAmount = msg.value;
        } else {
            require(msg.value == 0, "Cannot send native ETH to an ERC20 token pool");
            uint256 balanceBefore = IERC20(pool.tokenAddress).balanceOf(address(this));
            bool success = IERC20(pool.tokenAddress).transferFrom(msg.sender, address(this), 100 * 10**18);
            require(success, "Token transfer asset matching failed");
            uint256 balanceAfter = IERC20(pool.tokenAddress).balanceOf(address(this));
            depositAmount = balanceAfter - balanceBefore;
        }

        if (isStaking[_poolId][msg.sender] && stakingBalance[_poolId][msg.sender] > 0) {
            uint256 outPlanYield = calculateYield(_poolId, msg.sender);
            if (outPlanYield > 0) {
                token.mint(msg.sender, outPlanYield);
            }
        }

        stakingBalance[_poolId][msg.sender] += depositAmount;
        depositStart[_poolId][msg.sender] = block.timestamp;
        isStaking[_poolId][msg.sender] = true;
        pool.totalStaked += depositAmount;

        emit Deposit(msg.sender, _poolId, depositAmount, block.timestamp);
    }

    function withdraw(uint256 _poolId) public {
        require(_poolId < pools.length, "Invalid Pool index ID");
        require(isStaking[_poolId][msg.sender], "No active position in this asset vault");
        
        PoolInfo storage pool = pools[_poolId];
        uint256 principalBalance = stakingBalance[_poolId][msg.sender];
        require(principalBalance > 0, "Staking balance cannot be zero");

        uint256 paymentYield = calculateYield(_poolId, msg.sender);
        
        stakingBalance[_poolId][msg.sender] = 0;
        depositStart[_poolId][msg.sender] = 0;
        isStaking[_poolId][msg.sender] = false;
        pool.totalStaked -= principalBalance;

        if (pool.tokenAddress == address(0)) {
            payable(msg.sender).transfer(principalBalance);
        } else {
            bool success = IERC20(pool.tokenAddress).transfer(msg.sender, principalBalance);
            require(success, "Principal return transfer failed");
        }

        if (paymentYield > 0) {
            token.mint(msg.sender, paymentYield);
        }

        emit Withdraw(msg.sender, _poolId, principalBalance, paymentYield, block.timestamp);
    }

    function calculateYield(uint256 _poolId, address _user) public view returns (uint256) {
        if (!isStaking[_poolId][_user] || depositStart[_poolId][_user] == 0) return 0;
        uint256 duration = block.timestamp - depositStart[_poolId][_user];
        uint256 principal = stakingBalance[_poolId][_user];
        PoolInfo storage pool = pools[_poolId];
        return (principal * pool.poolApyRate * duration) / 1e11;
    }

    function getPoolsCount() public view returns (uint256) {
        return pools.length;
    }
}