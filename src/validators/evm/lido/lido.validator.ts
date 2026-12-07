import { ethers } from 'ethers';
import {
  ActionArguments,
  TransactionType,
  ValidationContext,
  ValidationResult,
} from '../../../types';
import { BaseEVMValidator, EVMTransaction } from '../base.validator';

const LIDO_CONTRACTS = {
  stETH: '0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84',
  wstETH: '0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0',
  // Submits with a referral and wraps in one call; ETH sent to wstETH directly drops the referral.
  wstETHReferralStaker: '0xa88f0329C2c4ce51ba3fc619BBf44efE7120Dd0d',
  withdrawalQueue: '0x889edC2eDab5f40e902b864aD4d7AdE8E412F9B1',
};

const LIDO_REFERRAL = '0x371240E80Bf84eC2bA8b55aE2fD0B467b16Db2be';

const STAKE_METHOD_BY_CONTRACT = new Map([
  [LIDO_CONTRACTS.stETH.toLowerCase(), 'submit'],
  [LIDO_CONTRACTS.wstETHReferralStaker.toLowerCase(), 'stakeETH'],
]);

const UNSTAKE_METHODS = new Set([
  'requestWithdrawals',
  'requestWithdrawalsWstETH',
]);

/** Spenders each Lido token may approve: the queue for exits, wstETH for wrapping stETH. */
const APPROVAL_SPENDERS_BY_TOKEN = new Map([
  [
    LIDO_CONTRACTS.stETH.toLowerCase(),
    new Set([
      LIDO_CONTRACTS.withdrawalQueue.toLowerCase(),
      LIDO_CONTRACTS.wstETH.toLowerCase(),
    ]),
  ],
  [
    LIDO_CONTRACTS.wstETH.toLowerCase(),
    new Set([LIDO_CONTRACTS.withdrawalQueue.toLowerCase()]),
  ],
]);

const LIDO_ABI = [
  'function submit(address _referral) payable returns (uint256)',
  'function stakeETH(address _referral) payable returns (uint256)',
  'function requestWithdrawals(uint256[] _amounts, address _owner) returns (uint256[])',
  'function requestWithdrawalsWstETH(uint256[] _amounts, address _owner) returns (uint256[])',
  'function claimWithdrawal(uint256 _requestId)',
  'function claimWithdrawals(uint256[] _requestIds, uint256[] _hints)',
  'function approve(address spender, uint256 amount) returns (bool)',
  'function wrap(uint256 _stETHAmount) returns (uint256)',
  'function unwrap(uint256 _wstETHAmount) returns (uint256)',
];

export class LidoValidator extends BaseEVMValidator {
  private readonly lidoInterface: ethers.Interface;

  constructor() {
    super();
    this.lidoInterface = new ethers.Interface(LIDO_ABI);
  }

  getSupportedTransactionTypes(): TransactionType[] {
    return [
      TransactionType.STAKE,
      TransactionType.UNSTAKE,
      TransactionType.CLAIM_UNSTAKED,
      TransactionType.APPROVAL,
      TransactionType.WRAP,
      TransactionType.UNWRAP,
    ];
  }

  validate(
    unsignedTransaction: string,
    transactionType: TransactionType,
    userAddress: string,
    _args?: ActionArguments,
    _context?: ValidationContext,
  ): ValidationResult {
    const decoded = this.decodeEVMTransaction(unsignedTransaction);
    if (!decoded.isValid || !decoded.transaction) {
      return this.blocked('Failed to decode EVM transaction', {
        error: decoded.error,
      });
    }

    const tx = decoded.transaction;

    const fromErr = this.ensureTransactionFromIsUser(tx, userAddress);
    if (fromErr) return fromErr;

    const chainErr = this.ensureChainIdEquals(
      tx,
      1,
      'Lido only supported on Ethereum mainnet',
    );
    if (chainErr) return chainErr;

    switch (transactionType) {
      case TransactionType.STAKE:
        return this.validateStake(tx);
      case TransactionType.UNSTAKE:
        return this.validateUnstake(tx, userAddress);
      case TransactionType.CLAIM_UNSTAKED:
        return this.validateClaim(tx);
      case TransactionType.APPROVAL:
        return this.validateApproval(tx);
      case TransactionType.WRAP:
        return this.validateWrapOrUnwrap(tx, 'wrap');
      case TransactionType.UNWRAP:
        return this.validateWrapOrUnwrap(tx, 'unwrap');
      default:
        return this.blocked('Unsupported transaction type', {
          transactionType,
        });
    }
  }

  private validateStake(tx: EVMTransaction): ValidationResult {
    const expectedMethod = STAKE_METHOD_BY_CONTRACT.get(
      tx.to?.toLowerCase() ?? '',
    );
    if (expectedMethod === undefined) {
      return this.blocked('Transaction not to a Lido staking contract', {
        expected: [LIDO_CONTRACTS.stETH, LIDO_CONTRACTS.wstETHReferralStaker],
        actual: tx.to,
      });
    }

    const result = this.parseAndValidateCalldata(tx, this.lidoInterface);
    if ('error' in result) return result.error;

    const { parsed } = result;

    if (parsed.name !== expectedMethod) {
      return this.blocked('Invalid method for staking', {
        expected: expectedMethod,
        actual: parsed.name,
      });
    }

    const value = BigInt(tx.value ?? '0');
    if (value <= 0n) {
      return this.blocked('Stake must send ETH value', {
        value: value.toString(),
      });
    }

    const [referral] = parsed.args;
    if (referral.toLowerCase() !== LIDO_REFERRAL.toLowerCase()) {
      return this.blocked('Invalid referral address', {
        expected: LIDO_REFERRAL,
        actual: referral,
      });
    }

    return this.safe();
  }

  private validateUnstake(
    tx: EVMTransaction,
    userAddress: string,
  ): ValidationResult {
    if (tx.to?.toLowerCase() !== LIDO_CONTRACTS.withdrawalQueue.toLowerCase()) {
      return this.blocked('Transaction not to Lido Withdrawal Queue contract', {
        expected: LIDO_CONTRACTS.withdrawalQueue,
        actual: tx.to,
      });
    }

    const value = BigInt(tx.value ?? '0');
    if (value > 0n) {
      return this.blocked('Unstake should not send ETH value', {
        value: value.toString(),
      });
    }

    const result = this.parseAndValidateCalldata(tx, this.lidoInterface);
    if ('error' in result) return result.error;

    const { parsed } = result;

    if (!UNSTAKE_METHODS.has(parsed.name)) {
      return this.blocked('Invalid method for unstaking', {
        expected: Array.from(UNSTAKE_METHODS),
        actual: parsed.name,
      });
    }

    const [amounts, owner] = parsed.args;

    if (owner.toLowerCase() !== userAddress.toLowerCase()) {
      return this.blocked('Withdrawal request owner is not user address', {
        expected: userAddress,
        actual: owner,
      });
    }

    if (!Array.isArray(amounts) || amounts.length === 0) {
      return this.blocked('Withdrawal amounts array is empty');
    }

    return this.safe();
  }

  private validateClaim(tx: EVMTransaction): ValidationResult {
    if (tx.to?.toLowerCase() !== LIDO_CONTRACTS.withdrawalQueue.toLowerCase()) {
      return this.blocked('Transaction not to Lido Withdrawal Queue contract', {
        expected: LIDO_CONTRACTS.withdrawalQueue,
        actual: tx.to,
      });
    }

    const claimValue = BigInt(tx.value ?? '0');
    if (claimValue > 0n) {
      return this.blocked('Claim should not send ETH value', {
        value: claimValue.toString(),
      });
    }

    const result = this.parseAndValidateCalldata(tx, this.lidoInterface);
    if ('error' in result) return result.error;

    const { parsed } = result;

    if (parsed.name === 'claimWithdrawal') {
      return this.safe();
    } else if (parsed.name === 'claimWithdrawals') {
      const [requestIds, hints] = parsed.args;

      if (requestIds.length === 0) {
        return this.blocked('Request IDs array is empty');
      }

      if (requestIds.length !== hints.length) {
        return this.blocked('Request IDs and hints arrays length mismatch', {
          requestIdsLength: requestIds.length,
          hintsLength: hints.length,
        });
      }

      return this.safe();
    } else {
      return this.blocked('Invalid method for claiming', {
        expected: 'claimWithdrawal or claimWithdrawals',
        actual: parsed.name,
      });
    }
  }

  private validateApproval(tx: EVMTransaction): ValidationResult {
    const allowedSpenders = APPROVAL_SPENDERS_BY_TOKEN.get(
      tx.to?.toLowerCase() ?? '',
    );
    if (allowedSpenders === undefined) {
      return this.blocked('Approval not to a Lido token contract', {
        expected: [LIDO_CONTRACTS.stETH, LIDO_CONTRACTS.wstETH],
        actual: tx.to,
      });
    }

    const value = BigInt(tx.value ?? '0');
    if (value > 0n) {
      return this.blocked('Approval should not send ETH value', {
        value: value.toString(),
      });
    }

    const result = this.parseAndValidateCalldata(tx, this.lidoInterface);
    if ('error' in result) return result.error;

    const { parsed } = result;

    if (parsed.name !== 'approve') {
      return this.blocked('Invalid method for approval', {
        expected: 'approve',
        actual: parsed.name,
      });
    }

    const [spender, amount] = parsed.args;
    if (!allowedSpenders.has(spender.toLowerCase())) {
      return this.blocked('Approval spender is not allowed for this token', {
        token: tx.to,
        spender,
      });
    }

    if (BigInt(amount) <= 0n) {
      return this.blocked('Approval amount must be greater than zero');
    }

    return this.safe();
  }

  private validateWrapOrUnwrap(
    tx: EVMTransaction,
    method: 'wrap' | 'unwrap',
  ): ValidationResult {
    const label = method === 'wrap' ? 'Wrap' : 'Unwrap';
    if (tx.to?.toLowerCase() !== LIDO_CONTRACTS.wstETH.toLowerCase()) {
      return this.blocked('Transaction not to Lido wstETH contract', {
        expected: LIDO_CONTRACTS.wstETH,
        actual: tx.to,
      });
    }

    const value = BigInt(tx.value ?? '0');
    if (value > 0n) {
      return this.blocked(`${label} should not send ETH value`, {
        value: value.toString(),
      });
    }

    const result = this.parseAndValidateCalldata(tx, this.lidoInterface);
    if ('error' in result) return result.error;

    const { parsed } = result;

    if (parsed.name !== method) {
      return this.blocked(`Invalid method for ${method}ping`, {
        expected: method,
        actual: parsed.name,
      });
    }

    const [amount] = parsed.args;
    if (BigInt(amount) <= 0n) {
      return this.blocked(`${label} amount must be greater than zero`);
    }

    return this.safe();
  }
}
