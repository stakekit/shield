import { ethers } from 'ethers';
import { Shield } from '../../../shield';
import { TransactionType } from '../../../types';
import { LidoValidator } from './lido.validator';

const STETH = '0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84';
const WSTETH = '0x7f39C581F595B53c5cb19bD0b3f8dA6c935E2Ca0';
const WSTETH_REFERRAL_STAKER = '0xa88f0329C2c4ce51ba3fc619BBf44efE7120Dd0d';
const WITHDRAWAL_QUEUE = '0x889edC2eDab5f40e902b864aD4d7AdE8E412F9B1';
const REFERRAL = '0x371240E80Bf84eC2bA8b55aE2fD0B467b16Db2be';
const ATTACKER = '0x000000000000000000000000000000000000dEaD';

const iface = new ethers.Interface([
  'function submit(address _referral) payable returns (uint256)',
  'function stakeETH(address _referral) payable returns (uint256)',
  'function requestWithdrawalsWstETH(uint256[] _amounts, address _owner) returns (uint256[])',
  'function approve(address spender, uint256 amount) returns (bool)',
  'function wrap(uint256 _stETHAmount) returns (uint256)',
  'function unwrap(uint256 _wstETHAmount) returns (uint256)',
  'function transfer(address to, uint256 amount) returns (bool)',
]);

const ONE_ETH = 10n ** 18n;

describe('LidoValidator wstETH flows', () => {
  const shield = new Shield();
  const yieldId = 'ethereum-eth-lido-staking';
  const userAddress = '0x742d35cc6634c0532925a3b844bc9e7595f0beb8';

  const buildTx = (to: string, data: string, value = 0n) =>
    JSON.stringify({
      to,
      from: userAddress,
      value: ethers.toQuantity(value),
      data,
      nonce: 0,
      gasLimit: '0x493e0',
      maxFeePerGas: '0x6fc23ac00',
      maxPriorityFeePerGas: '0x3b9aca00',
      chainId: 1,
      type: 2,
    });

  const validate = (unsignedTransaction: string) =>
    shield.validate({ yieldId, unsignedTransaction, userAddress });

  /** Asserts Shield rejects the transaction and returns the reason the given type gave. */
  const rejectionReason = (
    unsignedTransaction: string,
    type: TransactionType,
  ): string | undefined => {
    const result = validate(unsignedTransaction);
    expect(result.isValid).toBe(false);
    return result.details?.attempts?.find((attempt) => attempt.type === type)
      ?.reason;
  };

  it('lists APPROVAL, WRAP and UNWRAP among the Lido types', () => {
    const result = validate(buildTx(STETH, '0xdeadbeef'));
    expect(result.details?.supportedTypes).toEqual(
      expect.arrayContaining([
        TransactionType.STAKE,
        TransactionType.UNSTAKE,
        TransactionType.CLAIM_UNSTAKED,
        TransactionType.APPROVAL,
        TransactionType.WRAP,
        TransactionType.UNWRAP,
      ]),
    );
  });

  describe('STAKE via the wstETH referral staker', () => {
    const stakeEthData = iface.encodeFunctionData('stakeETH', [REFERRAL]);

    it('accepts stakeETH with the Lido referral', () => {
      const result = validate(
        buildTx(WSTETH_REFERRAL_STAKER, stakeEthData, ONE_ETH),
      );
      expect(result.isValid).toBe(true);
      expect(result.detectedType).toBe(TransactionType.STAKE);
    });

    it('rejects stakeETH with another referral', () => {
      const data = iface.encodeFunctionData('stakeETH', [ATTACKER]);
      const tx = buildTx(WSTETH_REFERRAL_STAKER, data, ONE_ETH);
      expect(rejectionReason(tx, TransactionType.STAKE)).toContain(
        'Invalid referral address',
      );
    });

    it('rejects stakeETH without ETH value', () => {
      const tx = buildTx(WSTETH_REFERRAL_STAKER, stakeEthData);
      expect(rejectionReason(tx, TransactionType.STAKE)).toContain(
        'Stake must send ETH value',
      );
    });

    it('rejects stakeETH sent to the wstETH token', () => {
      const tx = buildTx(WSTETH, stakeEthData, ONE_ETH);
      expect(rejectionReason(tx, TransactionType.STAKE)).toContain(
        'Transaction not to a Lido staking contract',
      );
    });

    it('rejects plain ETH sent to the wstETH token, which drops the referral', () => {
      expect(validate(buildTx(WSTETH, '0x', ONE_ETH)).isValid).toBe(false);
    });

    it('rejects submit calldata sent to the referral staker', () => {
      const data = iface.encodeFunctionData('submit', [REFERRAL]);
      const tx = buildTx(WSTETH_REFERRAL_STAKER, data, ONE_ETH);
      expect(rejectionReason(tx, TransactionType.STAKE)).toContain(
        'Invalid method for staking',
      );
    });

    it('rejects submit without ETH value', () => {
      const data = iface.encodeFunctionData('submit', [REFERRAL]);
      expect(
        rejectionReason(buildTx(STETH, data), TransactionType.STAKE),
      ).toContain('Stake must send ETH value');
    });

    it('rejects stakeETH calldata sent to the stETH contract', () => {
      const tx = buildTx(STETH, stakeEthData, ONE_ETH);
      expect(rejectionReason(tx, TransactionType.STAKE)).toContain(
        'Invalid method for staking',
      );
    });

    it('rejects stakeETH with trailing bytes', () => {
      const tx = buildTx(WSTETH_REFERRAL_STAKER, stakeEthData + '00', ONE_ETH);
      expect(validate(tx).isValid).toBe(false);
    });
  });

  describe('UNSTAKE via requestWithdrawalsWstETH', () => {
    const encode = (amounts: bigint[], owner: string) =>
      iface.encodeFunctionData('requestWithdrawalsWstETH', [amounts, owner]);

    it('accepts a single request owned by the user', () => {
      const result = validate(
        buildTx(WITHDRAWAL_QUEUE, encode([ONE_ETH], userAddress)),
      );
      expect(result.isValid).toBe(true);
      expect(result.detectedType).toBe(TransactionType.UNSTAKE);
    });

    it('accepts a split exit with several requests', () => {
      const amounts = [900n * ONE_ETH, 900n * ONE_ETH, 900n * ONE_ETH];
      const result = validate(
        buildTx(WITHDRAWAL_QUEUE, encode(amounts, userAddress)),
      );
      expect(result.isValid).toBe(true);
      expect(result.detectedType).toBe(TransactionType.UNSTAKE);
    });

    it('rejects a request owned by someone else', () => {
      const tx = buildTx(WITHDRAWAL_QUEUE, encode([ONE_ETH], ATTACKER));
      expect(rejectionReason(tx, TransactionType.UNSTAKE)).toContain(
        'Withdrawal request owner is not user address',
      );
    });

    it('rejects an empty amounts array', () => {
      const tx = buildTx(WITHDRAWAL_QUEUE, encode([], userAddress));
      expect(rejectionReason(tx, TransactionType.UNSTAKE)).toContain(
        'Withdrawal amounts array is empty',
      );
    });

    it('rejects a request sent to another contract', () => {
      const tx = buildTx(WSTETH, encode([ONE_ETH], userAddress));
      expect(rejectionReason(tx, TransactionType.UNSTAKE)).toContain(
        'Transaction not to Lido Withdrawal Queue contract',
      );
    });

    it('rejects a request that sends ETH', () => {
      const tx = buildTx(WITHDRAWAL_QUEUE, encode([ONE_ETH], userAddress), 1n);
      expect(rejectionReason(tx, TransactionType.UNSTAKE)).toContain(
        'Unstake should not send ETH value',
      );
    });
  });

  describe('APPROVAL', () => {
    const approve = (spender: string, amount = ONE_ETH) =>
      iface.encodeFunctionData('approve', [spender, amount]);

    it.each([
      ['stETH to the withdrawal queue (stETH exit)', STETH, WITHDRAWAL_QUEUE],
      [
        'wstETH to the withdrawal queue (wstETH exit)',
        WSTETH,
        WITHDRAWAL_QUEUE,
      ],
      ['stETH to wstETH (wrap)', STETH, WSTETH],
    ])('accepts %s', (_label, token, spender) => {
      const result = validate(buildTx(token, approve(spender)));
      expect(result.isValid).toBe(true);
      expect(result.detectedType).toBe(TransactionType.APPROVAL);
    });

    it.each([
      ['stETH to an unknown spender', STETH, ATTACKER],
      ['wstETH to an unknown spender', WSTETH, ATTACKER],
      ['wstETH to itself', WSTETH, WSTETH],
      ['stETH to the referral staker', STETH, WSTETH_REFERRAL_STAKER],
    ])('rejects %s', (_label, token, spender) => {
      const tx = buildTx(token, approve(spender));
      expect(rejectionReason(tx, TransactionType.APPROVAL)).toContain(
        'Approval spender is not allowed for this token',
      );
    });

    it('rejects approve on a token that is not stETH or wstETH', () => {
      const tx = buildTx(ATTACKER, approve(WITHDRAWAL_QUEUE));
      expect(rejectionReason(tx, TransactionType.APPROVAL)).toContain(
        'Approval not to a Lido token contract',
      );
    });

    it('rejects a zero approval', () => {
      const tx = buildTx(STETH, approve(WITHDRAWAL_QUEUE, 0n));
      expect(rejectionReason(tx, TransactionType.APPROVAL)).toContain(
        'Approval amount must be greater than zero',
      );
    });

    it('rejects an approval that sends ETH', () => {
      const tx = buildTx(STETH, approve(WITHDRAWAL_QUEUE), 1n);
      expect(rejectionReason(tx, TransactionType.APPROVAL)).toContain(
        'Approval should not send ETH value',
      );
    });

    it('rejects a transfer on stETH', () => {
      const data = iface.encodeFunctionData('transfer', [ATTACKER, ONE_ETH]);
      expect(validate(buildTx(STETH, data)).isValid).toBe(false);
    });
  });

  describe.each([
    [TransactionType.WRAP, 'wrap'],
    [TransactionType.UNWRAP, 'unwrap'],
  ] as const)('%s', (type, method) => {
    const encode = (amount = ONE_ETH) =>
      iface.encodeFunctionData(method, [amount]);

    it(`accepts ${method} on wstETH`, () => {
      const result = validate(buildTx(WSTETH, encode()));
      expect(result.isValid).toBe(true);
      expect(result.detectedType).toBe(type);
    });

    it(`rejects ${method} on another contract`, () => {
      expect(rejectionReason(buildTx(STETH, encode()), type)).toContain(
        'Transaction not to Lido wstETH contract',
      );
    });

    it(`rejects a zero ${method}`, () => {
      expect(rejectionReason(buildTx(WSTETH, encode(0n)), type)).toContain(
        'amount must be greater than zero',
      );
    });

    it(`rejects ${method} that sends ETH`, () => {
      expect(rejectionReason(buildTx(WSTETH, encode(), 1n), type)).toContain(
        'should not send ETH value',
      );
    });

    it(`rejects ${method} with trailing bytes`, () => {
      expect(validate(buildTx(WSTETH, encode() + 'ff')).isValid).toBe(false);
    });
  });

  it('rejects wrap calldata validated as UNWRAP', () => {
    const data = iface.encodeFunctionData('wrap', [ONE_ETH]);
    const result = new LidoValidator().validate(
      buildTx(WSTETH, data),
      TransactionType.UNWRAP,
      userAddress,
    );
    expect(result.isValid).toBe(false);
    expect(result.reason).toContain('Invalid method for unwrapping');
  });
});
