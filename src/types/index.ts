export interface ValidationResult {
  isValid: boolean;
  reason?: string;
  details?: {
    yieldId?: string;
    matchedTypes?: TransactionType[];
    supportedTypes?: TransactionType[];
    warning?: string;
    flags?: string[]; // non-blocking signals, e.g. 'ZERO_AMOUNT'
    attempts?: {
      type?: TransactionType;
      reason?: string;
    }[];
  };
  detectedType?: TransactionType;
}

export type ActionArguments = {
  /** Declared intent amount in base units (wei) — must exactly match calldata units. Integer string. */
  amount?: string;
  /**
   * Declared exit share amount in vault-share base units (wei integer string).
   * Same contract as `amount`: no decimal conversion.
   * (not human-readable `shareAmount`). Used for ERC-4626 `redeem` and Marinade mSOL
   * unstake intent checks.
   */
  shareAmount?: string;
  /** Informational only: token decimals for the declared amount. Not used in comparison. */
  decimals?: number;
  validatorAddress?: string;
  validatorAddresses?: string[];
  tronResource?: TronResourceType;
  providerId?: string;
  duration?: number;
  inputToken?: string;
  subnetId?: number;
  feeConfigurationId?: string;
  cosmosPubKey?: string;
  tezosPubKey?: string;
  nominatorAddress?: string;
  receiverAddress?: string;
  nftIds?: string[];
  /**
   * Solana MERGE / SPLIT (optional): signer-controlled stake account pubkeys.
   * When it lists at least one account, every merge destination and source, and
   * the SPLIT source stake account, must be in it. An empty list is the same as
   * omitting it.
   */
  stakeAccounts?: string[];
  /**
   * The execution speed requested for an exit that offers both. For Marinade mSOL,
   * `true` requires a liquid unstake and `false` a delayed unstake ticket; omitted
   * accepts either.
   */
  useInstantExecution?: boolean;
};

export interface FeeConfiguration {
  depositFeeBps?: number;
  feeRecipientAddress?: string;
  allocatorVaultAddress?: string;
  /** Input token of the injected OAV. Required for injected-OAV APPROVAL. */
  allocatorVaultInputTokenAddress?: string;
}

export interface ValidationContext {
  feeConfiguration?: FeeConfiguration[];
}

export enum TransactionType {
  SWAP = 'SWAP',
  DEPOSIT = 'DEPOSIT',
  APPROVAL = 'APPROVAL',
  STAKE = 'STAKE',
  CLAIM_UNSTAKED = 'CLAIM_UNSTAKED',
  CLAIM_REWARDS = 'CLAIM_REWARDS',
  RESTAKE_REWARDS = 'RESTAKE_REWARDS',
  UNSTAKE = 'UNSTAKE',
  SPLIT = 'SPLIT',
  MERGE = 'MERGE',
  LOCK = 'LOCK',
  UNLOCK = 'UNLOCK',
  SUPPLY = 'SUPPLY',
  BRIDGE = 'BRIDGE',
  VOTE = 'VOTE',
  REVOKE = 'REVOKE',
  RESTAKE = 'RESTAKE',
  REBOND = 'REBOND',
  WITHDRAW = 'WITHDRAW',
  WITHDRAW_ALL = 'WITHDRAW_ALL',
  CREATE_ACCOUNT = 'CREATE_ACCOUNT',
  REVEAL = 'REVEAL',
  MIGRATE = 'MIGRATE',
  DELEGATE = 'DELEGATE',
  UNDELEGATE = 'UNDELEGATE',
  UTXO_P_TO_C_IMPORT = 'UTXO_P_TO_C_IMPORT',
  UTXO_C_TO_P_IMPORT = 'UTXO_C_TO_P_IMPORT',
  WRAP = 'WRAP',
  UNWRAP = 'UNWRAP',
  UNFREEZE_LEGACY = 'UNFREEZE_LEGACY',
  UNFREEZE_LEGACY_BANDWIDTH = 'UNFREEZE_LEGACY_BANDWIDTH',
  UNFREEZE_LEGACY_ENERGY = 'UNFREEZE_LEGACY_ENERGY',
  UNFREEZE_BANDWIDTH = 'UNFREEZE_BANDWIDTH',
  UNFREEZE_ENERGY = 'UNFREEZE_ENERGY',
  FREEZE_BANDWIDTH = 'FREEZE_BANDWIDTH',
  FREEZE_ENERGY = 'FREEZE_ENERGY',
  UNDELEGATE_BANDWIDTH = 'UNDELEGATE_BANDWIDTH',
  UNDELEGATE_ENERGY = 'UNDELEGATE_ENERGY',
  P2P_NODE_REQUEST = 'P2P_NODE_REQUEST',
  CREATE_EIGENPOD = 'CREATE_EIGENPOD',
  VERIFY_WITHDRAW_CREDENTIALS = 'VERIFY_WITHDRAW_CREDENTIALS',
  START_CHECKPOINT = 'START_CHECKPOINT',
  VERIFY_CHECKPOINT_PROOFS = 'VERIFY_CHECKPOINT_PROOFS',
  QUEUE_WITHDRAWALS = 'QUEUE_WITHDRAWALS',
  COMPLETE_QUEUED_WITHDRAWALS = 'COMPLETE_QUEUED_WITHDRAWALS',
  LUGANODES_PROVISION = 'LUGANODES_PROVISION',
  LUGANODES_EXIT_REQUEST = 'LUGANODES_EXIT_REQUEST',
  INFSTONES_PROVISION = 'INFSTONES_PROVISION',
  INFSTONES_EXIT_REQUEST = 'INFSTONES_EXIT_REQUEST',
  INFSTONES_CLAIM_REQUEST = 'INFSTONES_CLAIM_REQUEST',
}

export enum TronResourceType {
  BANDWIDTH = 'BANDWIDTH',
  ENERGY = 'ENERGY',
}
