import { handleJsonRequest } from './handler';

describe('handleJsonRequest', () => {
  // Helper to parse response
  const call = (req: object | string) => {
    const input = typeof req === 'string' ? req : JSON.stringify(req);
    return JSON.parse(handleJsonRequest(input));
  };
  const userAddress = '0x742d35cc6634c0532925a3b844bc9e7595f0beb8';
  const referralAddress = '0x371240E80Bf84eC2bA8b55aE2fD0B467b16Db2be';
  const validLidoStakeTx = {
    to: '0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84',
    from: userAddress,
    value: '0xde0b6b3a7640000',
    data: '0xa1903eab' + referralAddress.slice(2).padStart(64, '0'),
    chainId: 1,
  };

  describe('validate operation', () => {
    // Use the same test data as shield.test.ts

    const validLidoUnstakeTx = {
      to: '0x889edC2eDab5f40e902b864aD4d7AdE8E412F9B1', // Lido withdrawal queue
      from: userAddress,
      value: '0x0',
      data:
        '0xd6681042' + // requestWithdrawals function selector
        '0000000000000000000000000000000000000000000000000000000000000040' + // amounts offset
        '000000000000000000000000' +
        userAddress.slice(2) + // owner
        '0000000000000000000000000000000000000000000000000000000000000001' + // array length
        '0000000000000000000000000000000000000000000000000de0b6b3a7640000', // amount
      chainId: 1,
    };

    it('should validate a correct Lido stake transaction', () => {
      const response = call({
        apiVersion: '1.0',
        operation: 'validate',
        yieldId: 'ethereum-eth-lido-staking',
        unsignedTransaction: JSON.stringify(validLidoStakeTx),
        userAddress: userAddress,
      });

      expect(response.ok).toBe(true);
      expect(response.result.isValid).toBe(true);
      expect(response.result.detectedType).toBe('STAKE');
      expect(response.meta.requestHash).toMatch(/^[a-f0-9]{64}$/);
    });

    it('should validate a correct Lido unstake transaction', () => {
      const response = call({
        apiVersion: '1.0',
        operation: 'validate',
        yieldId: 'ethereum-eth-lido-staking',
        unsignedTransaction: JSON.stringify(validLidoUnstakeTx),
        userAddress: userAddress,
      });

      expect(response.ok).toBe(true);
      expect(response.result.isValid).toBe(true);
      expect(response.result.detectedType).toBe('UNSTAKE');
    });

    it('should reject transaction with wrong referral address', () => {
      const invalidReferralTx = {
        ...validLidoStakeTx,
        data:
          '0xa1903eab' +
          '0000000000000000000000000000000000000000000000000000000000000000', // wrong referral
      };

      const response = call({
        apiVersion: '1.0',
        operation: 'validate',
        yieldId: 'ethereum-eth-lido-staking',
        unsignedTransaction: JSON.stringify(invalidReferralTx),
        userAddress: userAddress,
      });

      expect(response.ok).toBe(true); // Request succeeded
      expect(response.result.isValid).toBe(false); // But validation failed
      expect(response.result.reason).toContain(
        'No matching operation pattern found',
      );
    });

    it('should reject transaction with wrong contract address', () => {
      const wrongContractTx = {
        ...validLidoStakeTx,
        to: '0x0000000000000000000000000000000000000000', // wrong contract
      };

      const response = call({
        apiVersion: '1.0',
        operation: 'validate',
        yieldId: 'ethereum-eth-lido-staking',
        unsignedTransaction: JSON.stringify(wrongContractTx),
        userAddress: userAddress,
      });

      expect(response.ok).toBe(true);
      expect(response.result.isValid).toBe(false);
    });

    it('should reject transaction with wrong from address', () => {
      const wrongFromTx = {
        ...validLidoStakeTx,
        from: '0x0000000000000000000000000000000000000001', // different from userAddress
      };

      const response = call({
        apiVersion: '1.0',
        operation: 'validate',
        yieldId: 'ethereum-eth-lido-staking',
        unsignedTransaction: JSON.stringify(wrongFromTx),
        userAddress: userAddress,
      });

      expect(response.ok).toBe(true);
      expect(response.result.isValid).toBe(false);
    });

    it('should return error for missing yieldId', () => {
      const response = call({
        apiVersion: '1.0',
        operation: 'validate',
        unsignedTransaction: JSON.stringify(validLidoStakeTx),
        userAddress: userAddress,
      });

      expect(response.ok).toBe(false);
      expect(response.error.code).toBe('MISSING_REQUIRED_FIELD');
    });

    it('should return error for missing unsignedTransaction', () => {
      const response = call({
        apiVersion: '1.0',
        operation: 'validate',
        yieldId: 'ethereum-eth-lido-staking',
        userAddress: userAddress,
      });

      expect(response.ok).toBe(false);
      expect(response.error.code).toBe('MISSING_REQUIRED_FIELD');
    });

    it('should return error for missing userAddress', () => {
      const response = call({
        apiVersion: '1.0',
        operation: 'validate',
        yieldId: 'ethereum-eth-lido-staking',
        unsignedTransaction: JSON.stringify(validLidoStakeTx),
      });

      expect(response.ok).toBe(false);
      expect(response.error.code).toBe('MISSING_REQUIRED_FIELD');
    });
  });

  describe('sUSDS referral deposit (client repro, real registry)', () => {
    // deposit(uint256 assets, address receiver, uint16 referral), selector 0x9b8d6d38
    const susdsYieldId =
      'ethereum-usds-susds-0xa3931d71877c0e7a3148cb7eb4463524fec27fbd-4626-vault';
    const susdsUserAddress = '0xA87D2b790668d51023A3A354a4FEAd156A37dd27';
    const DEPOSIT_REFERRAL_SELECTOR = '0x9b8d6d38';
    // 9986836000000000000 wei (9.986836 USDS)
    const ASSETS_WORD =
      '0000000000000000000000000000000000000000000000008a985e6df2154000';
    // receiver = user
    const RECEIVER_WORD =
      '000000000000000000000000a87d2b790668d51023a3a354a4fead156a37dd27';
    // referral = 3008 (0xbc0, Sky Ethereum ref code)
    const REFERRAL_WORD =
      '0000000000000000000000000000000000000000000000000000000000000bc0';
    // The ticket's unsignedTransaction, verbatim
    const susdsSupplyTx = {
      from: susdsUserAddress,
      gasLimit: '0x0f4240',
      to: '0xa3931d71877C0E7a3148CB7Eb4463524FEc27fbD', // sUSDS vault
      data:
        DEPOSIT_REFERRAL_SELECTOR + ASSETS_WORD + RECEIVER_WORD + REFERRAL_WORD,
      nonce: 67,
      type: 2,
      maxFeePerGas: '0x272417a9',
      maxPriorityFeePerGas: '0x09f815',
      chainId: 1,
    };
    it('should validate the client’s exact rejected SUPPLY transaction as SAFE', () => {
      const response = call({
        apiVersion: '1.0',
        operation: 'validate',
        yieldId: susdsYieldId,
        unsignedTransaction: JSON.stringify(susdsSupplyTx),
        userAddress: susdsUserAddress,
      });
      expect(response.ok).toBe(true);
      expect(response.result.isValid).toBe(true);
      expect(response.result.detectedType).toBe('SUPPLY');
    });
    it('should reject the same calldata with the receiver word redirected', () => {
      const attackerWord =
        '000000000000000000000000000000000000000000000000000000000000bad1';
      const tamperedTx = {
        ...susdsSupplyTx,
        data:
          DEPOSIT_REFERRAL_SELECTOR +
          ASSETS_WORD +
          attackerWord +
          REFERRAL_WORD,
      };
      const response = call({
        apiVersion: '1.0',
        operation: 'validate',
        yieldId: susdsYieldId,
        unsignedTransaction: JSON.stringify(tamperedTx),
        userAddress: susdsUserAddress,
      });
      expect(response.ok).toBe(true); // request succeeded
      expect(response.result.isValid).toBe(false); // but validation blocked
      expect(response.result.reason).toContain(
        'No matching operation pattern found',
      );
      const supplyAttempt = response.result.details?.attempts?.find(
        (a: { type: string; reason?: string }) => a.type === 'SUPPLY',
      );
      expect(supplyAttempt?.reason).toContain(
        'Receiver address does not match',
      );
    });
  });

  describe('optional parameters: args and context', () => {
    it('should forward args parameter to Shield validator', () => {
      const response = call({
        apiVersion: '1.0',
        operation: 'validate',
        yieldId: 'ethereum-eth-lido-staking',
        unsignedTransaction: JSON.stringify(validLidoStakeTx),
        userAddress: userAddress,
        args: {
          amount: '1000000000000000000',
        },
      });

      expect(response.ok).toBe(true);
      expect(response.result.isValid).toBe(true);
    });

    it('should forward context parameter to Shield validator', () => {
      const response = call({
        apiVersion: '1.0',
        operation: 'validate',
        yieldId: 'ethereum-eth-lido-staking',
        unsignedTransaction: JSON.stringify(validLidoStakeTx),
        userAddress: userAddress,
        context: {
          feeConfiguration: [
            {
              depositFeeBps: 100,
              feeRecipientAddress: '0x1234567890123456789012345678901234567890',
            },
          ],
        },
      });

      expect(response.ok).toBe(true);
      expect(response.result.isValid).toBe(true);
    });

    it('should forward both args and context parameters together', () => {
      const response = call({
        apiVersion: '1.0',
        operation: 'validate',
        yieldId: 'ethereum-eth-lido-staking',
        unsignedTransaction: JSON.stringify(validLidoStakeTx),
        userAddress: userAddress,
        args: {
          amount: '1000000000000000000',
        },
        context: {
          feeConfiguration: [
            {
              depositFeeBps: 50,
              feeRecipientAddress: '0x1234567890123456789012345678901234567890',
            },
          ],
        },
      });

      expect(response.ok).toBe(true);
      expect(response.result.isValid).toBe(true);
    });
  });

  describe('schema: args.amount and args.decimals boundaries', () => {
    // 78 decimal digits — the schema's maxLength for args.amount
    const MAX_UINT256_STRING = (2n ** 256n - 1n).toString();
    const validRequest = (args: object) => ({
      apiVersion: '1.0',
      operation: 'validate',
      yieldId: 'ethereum-eth-lido-staking',
      unsignedTransaction: JSON.stringify(validLidoStakeTx),
      userAddress,
      args,
    });
    it('accepts args.decimals as an integer', () => {
      const response = call(validRequest({ amount: '1000000', decimals: 6 }));
      // Schema accepted (not a SCHEMA_VALIDATION_ERROR) and the request
      // proceeded to actual validation.
      expect(response.ok).toBe(true);
      expect(response.result.isValid).toBe(true);
    });
    it('accepts args.decimals at the bounds (0 and 255)', () => {
      const zero = call(validRequest({ decimals: 0 }));
      expect(zero.ok).toBe(true);
      const max = call(validRequest({ decimals: 255 }));
      expect(max.ok).toBe(true);
    });
    it('rejects fractional args.decimals', () => {
      const response = call(validRequest({ decimals: 6.5 }));
      expect(response.ok).toBe(false);
      expect(response.error.code).toBe('SCHEMA_VALIDATION_ERROR');
    });
    it('rejects args.decimals above 255', () => {
      const response = call(validRequest({ decimals: 256 }));
      expect(response.ok).toBe(false);
      expect(response.error.code).toBe('SCHEMA_VALIDATION_ERROR');
    });
    it('rejects negative args.decimals', () => {
      const response = call(validRequest({ decimals: -1 }));
      expect(response.ok).toBe(false);
      expect(response.error.code).toBe('SCHEMA_VALIDATION_ERROR');
    });
    it('rejects non-numeric args.decimals', () => {
      const response = call(validRequest({ decimals: '6' }));
      expect(response.ok).toBe(false);
      expect(response.error.code).toBe('SCHEMA_VALIDATION_ERROR');
    });
    it('accepts a 78-digit args.amount (maxUint256)', () => {
      expect(MAX_UINT256_STRING.length).toBe(78); // pin the schema boundary
      const response = call(validRequest({ amount: MAX_UINT256_STRING }));
      expect(response.ok).toBe(true);
      // Lido ignores args.amount today (amount validation is ERC-4626-only in
      // Phase 1), so a valid stake tx still validates.
      expect(response.result.isValid).toBe(true);
    });
    it('rejects args.amount longer than 78 characters', () => {
      const response = call(validRequest({ amount: '1'.repeat(79) }));
      expect(response.ok).toBe(false);
      expect(response.error.code).toBe('SCHEMA_VALIDATION_ERROR');
    });
    it('rejects human-readable args.amount ("0.01") — base-unit integers only', () => {
      const response = call(validRequest({ amount: '0.01', decimals: 6 }));
      expect(response.ok).toBe(false);
      expect(response.error.code).toBe('SCHEMA_VALIDATION_ERROR');
    });
    it('rejects non-numeric args.amount', () => {
      const response = call(validRequest({ amount: '1,000' }));
      expect(response.ok).toBe(false);
      expect(response.error.code).toBe('SCHEMA_VALIDATION_ERROR');
    });
  });

  describe('schema: args.shareAmount boundaries', () => {
    const MAX_UINT256_STRING = (2n ** 256n - 1n).toString();
    const validRequest = (args: object) => ({
      apiVersion: '1.0',
      operation: 'validate',
      yieldId: 'ethereum-eth-lido-staking',
      unsignedTransaction: JSON.stringify(validLidoStakeTx),
      userAddress,
      args,
    });
    it('accepts a 78-digit args.shareAmount (maxUint256)', () => {
      expect(MAX_UINT256_STRING.length).toBe(78);
      const response = call(validRequest({ shareAmount: MAX_UINT256_STRING }));
      expect(response.ok).toBe(true);
      // Lido ignores shareAmount; schema acceptance is what this pins.
      expect(response.result.isValid).toBe(true);
    });
    it('rejects args.shareAmount longer than 78 characters', () => {
      const response = call(validRequest({ shareAmount: '1'.repeat(79) }));
      expect(response.ok).toBe(false);
      expect(response.error.code).toBe('SCHEMA_VALIDATION_ERROR');
    });
    it('rejects human-readable args.shareAmount ("0.01") — base-unit integers only', () => {
      const response = call(validRequest({ shareAmount: '0.01' }));
      expect(response.ok).toBe(false);
      expect(response.error.code).toBe('SCHEMA_VALIDATION_ERROR');
    });
    it('rejects non-numeric args.shareAmount', () => {
      const response = call(validRequest({ shareAmount: '1,000' }));
      expect(response.ok).toBe(false);
      expect(response.error.code).toBe('SCHEMA_VALIDATION_ERROR');
    });
    // Schema stays permissive: both fields allowed at AJV layer.
    // Semantic reject is covered in erc4626.validator.test.ts
    // ("rejects when both amount and shareAmount are declared").
    it('accepts both amount and shareAmount at the schema layer', () => {
      const response = call(
        validRequest({ amount: '1000000', shareAmount: '1000' }),
      );
      expect(response.ok).toBe(true);
      expect(response.result.isValid).toBe(true); // Lido path; no ERC-4626 both-declared check
    });
  });

  describe('schema: context.feeConfiguration address fields', () => {
    const VALID_HEX = '0x1234567890123456789012345678901234567890';
    const validRequest = (context: object) => ({
      apiVersion: '1.0',
      operation: 'validate',
      yieldId: 'ethereum-eth-lido-staking',
      unsignedTransaction: JSON.stringify(validLidoStakeTx),
      userAddress,
      context,
    });
    it('accepts valid hex allocatorVaultAddress and allocatorVaultInputTokenAddress', () => {
      const response = call(
        validRequest({
          feeConfiguration: [
            {
              allocatorVaultAddress: VALID_HEX,
              allocatorVaultInputTokenAddress: VALID_HEX,
            },
          ],
        }),
      );
      expect(response.ok).toBe(true);
      expect(response.result.isValid).toBe(true);
    });
    it('accepts mixed-case checksum hex', () => {
      const response = call(
        validRequest({
          feeConfiguration: [
            {
              allocatorVaultAddress:
                '0x742d35Cc6634C0532925a3b844Bc9e7595f0bEb8',
              allocatorVaultInputTokenAddress:
                '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
            },
          ],
        }),
      );
      expect(response.ok).toBe(true);
      expect(response.error).toBeUndefined();
    });
    it('accepts allocatorVaultAddress without allocatorVaultInputTokenAddress (schema-optional)', () => {
      const response = call(
        validRequest({
          feeConfiguration: [{ allocatorVaultAddress: VALID_HEX }],
        }),
      );
      expect(response.ok).toBe(true);
      expect(response.result.isValid).toBe(true);
    });
    it('rejects allocatorVaultAddress "not-an-address" with SCHEMA_VALIDATION_ERROR', () => {
      const response = call(
        validRequest({
          feeConfiguration: [{ allocatorVaultAddress: 'not-an-address' }],
        }),
      );
      expect(response.ok).toBe(false);
      expect(response.error.code).toBe('SCHEMA_VALIDATION_ERROR');
    });
    it('rejects allocatorVaultInputTokenAddress "not-an-address" with SCHEMA_VALIDATION_ERROR', () => {
      const response = call(
        validRequest({
          feeConfiguration: [
            {
              allocatorVaultAddress: VALID_HEX,
              allocatorVaultInputTokenAddress: 'not-an-address',
            },
          ],
        }),
      );
      expect(response.ok).toBe(false);
      expect(response.error.code).toBe('SCHEMA_VALIDATION_ERROR');
    });
  });

  describe('isSupported operation', () => {
    it('should return supported: true for known yield', () => {
      const response = call({
        apiVersion: '1.0',
        operation: 'isSupported',
        yieldId: 'ethereum-eth-lido-staking',
      });

      expect(response.ok).toBe(true);
      expect(response.result.supported).toBe(true);
    });

    it('should return supported: false for unknown yield', () => {
      const response = call({
        apiVersion: '1.0',
        operation: 'isSupported',
        yieldId: 'unknown-yield-xyz',
      });

      expect(response.ok).toBe(true);
      expect(response.result.supported).toBe(false);
    });
  });

  describe('getSupportedYieldIds operation', () => {
    it('should return list of all supported yields', () => {
      const response = call({
        apiVersion: '1.0',
        operation: 'getSupportedYieldIds',
      });

      expect(response.ok).toBe(true);
      expect(response.result.yieldIds).toContain('ethereum-eth-lido-staking');
      expect(response.result.yieldIds).toContain(
        'solana-sol-native-multivalidator-staking',
      );
    });
  });

  describe('security: schema validation', () => {
    it('should reject invalid JSON', () => {
      const response = call('{ invalid json }');

      expect(response.ok).toBe(false);
      expect(response.error.code).toBe('PARSE_ERROR');
    });

    it('should reject unknown apiVersion', () => {
      const response = call({
        apiVersion: '2.0',
        operation: 'getSupportedYieldIds',
      });

      expect(response.ok).toBe(false);
      expect(response.error.code).toBe('SCHEMA_VALIDATION_ERROR');
    });

    it('should reject unknown operation', () => {
      const response = call({
        apiVersion: '1.0',
        operation: 'deleteEverything',
      });

      expect(response.ok).toBe(false);
      expect(response.error.code).toBe('SCHEMA_VALIDATION_ERROR');
    });

    it('should reject unknown properties (no injection)', () => {
      const response = call({
        apiVersion: '1.0',
        operation: 'getSupportedYieldIds',
        __proto__: { admin: true }, // Attempted prototype pollution
        maliciousField: 'value',
      });

      expect(response.ok).toBe(false);
      expect(response.error.code).toBe('SCHEMA_VALIDATION_ERROR');
    });

    it.each([
      [true, true],
      [false, true],
      ['yes', false],
    ])('handles args.useInstantExecution of %p', (value, accepted) => {
      const response = call({
        apiVersion: '1.0',
        operation: 'validate',
        yieldId: 'ethereum-eth-lido-staking',
        unsignedTransaction: JSON.stringify(validLidoStakeTx),
        userAddress,
        args: { useInstantExecution: value },
      });

      expect(response.ok).toBe(accepted);
    });

    it('should reject oversized yieldId', () => {
      const response = call({
        apiVersion: '1.0',
        operation: 'isSupported',
        yieldId: 'x'.repeat(300), // Exceeds 256 char limit
      });

      expect(response.ok).toBe(false);
      expect(response.error.code).toBe('SCHEMA_VALIDATION_ERROR');
    });
  });

  describe('security: tampering detection', () => {
    it('should reject transaction with appended data', () => {
      const tamperedTx = {
        ...validLidoStakeTx,
        data: validLidoStakeTx.data + 'deadbeef',
      };

      const response = call({
        apiVersion: '1.0',
        operation: 'validate',
        yieldId: 'ethereum-eth-lido-staking',
        unsignedTransaction: JSON.stringify(tamperedTx),
        userAddress: userAddress,
      });

      expect(response.ok).toBe(true);
      expect(response.result.isValid).toBe(false);
    });

    it('should reject transaction with modified function selector', () => {
      const tamperedTx = {
        ...validLidoStakeTx,
        data: '0xdeadbeef' + validLidoStakeTx.data.slice(10),
      };

      const response = call({
        apiVersion: '1.0',
        operation: 'validate',
        yieldId: 'ethereum-eth-lido-staking',
        unsignedTransaction: JSON.stringify(tamperedTx),
        userAddress: userAddress,
      });

      expect(response.ok).toBe(true);
      expect(response.result.isValid).toBe(false);
    });

    it('should reject truncated transaction data', () => {
      const truncatedTx = {
        ...validLidoStakeTx,
        data: validLidoStakeTx.data.slice(0, -8), // Remove last 4 bytes
      };

      const response = call({
        apiVersion: '1.0',
        operation: 'validate',
        yieldId: 'ethereum-eth-lido-staking',
        unsignedTransaction: JSON.stringify(truncatedTx),
        userAddress: userAddress,
      });

      expect(response.ok).toBe(true);
      expect(response.result.isValid).toBe(false);
    });

    it('should reject malformed JSON in unsignedTransaction', () => {
      const response = call({
        apiVersion: '1.0',
        operation: 'validate',
        yieldId: 'ethereum-eth-lido-staking',
        unsignedTransaction: '{ invalid json }',
        userAddress: userAddress,
      });

      expect(response.ok).toBe(true);
      expect(response.result.isValid).toBe(false);
    });
  });

  describe('security: input limits', () => {
    it('should reject oversized input', () => {
      const hugeInput = JSON.stringify({
        apiVersion: '1.0',
        operation: 'validate',
        yieldId: 'ethereum-eth-lido-staking',
        unsignedTransaction: 'x'.repeat(200 * 1024), // 200KB - over 100KB limit
        userAddress: '0x742d35cc6634c0532925a3b844bc9e7595f0beb8',
      });

      const response = JSON.parse(handleJsonRequest(hugeInput));

      expect(response.ok).toBe(false);
      expect(response.error.code).toBe('SCHEMA_VALIDATION_ERROR');
      expect(response.error.message).toContain('exceeds maximum size');
    });
  });

  describe('response integrity', () => {
    it('should include consistent requestHash for same input', () => {
      const input = { apiVersion: '1.0', operation: 'getSupportedYieldIds' };

      const response1 = call(input);
      const response2 = call(input);

      expect(response1.meta.requestHash).toBe(response2.meta.requestHash);
    });

    it('should include different requestHash for different input', () => {
      const response1 = call({
        apiVersion: '1.0',
        operation: 'getSupportedYieldIds',
      });
      const response2 = call({
        apiVersion: '1.0',
        operation: 'isSupported',
        yieldId: 'x',
      });

      expect(response1.meta.requestHash).not.toBe(response2.meta.requestHash);
    });
  });
});
