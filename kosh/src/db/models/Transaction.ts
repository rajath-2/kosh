import { Model } from '@nozbe/watermelondb';
import { field, date, relation, readonly } from '@nozbe/watermelondb/decorators';
import type Category from './Category';
import type OwnAccount from './OwnAccount';
import type Contact from './Contact';

export default class Transaction extends Model {
  static table = 'transactions';
  static associations = {
    categories: { type: 'belongs_to' as const, key: 'category_id' },
    own_accounts: { type: 'belongs_to' as const, key: 'account_ref' },
    contacts: { type: 'belongs_to' as const, key: 'counterparty_contact_id' },
  };

  @field('raw_capture_text') rawCaptureText!: string;
  @field('capture_channel') captureChannel!: string;
  @field('secondary_capture_text') secondaryCaptureText!: string | null;
  @field('secondary_capture_channel') secondaryCaptureChannel!: string | null;
  @field('source_package') sourcePackage!: string;
  @field('amount') amount!: number; // paise
  @field('direction') direction!: 'debit' | 'credit';
  @field('merchant_raw') merchantRaw!: string;
  @field('upi_ref_no') upiRefNo!: string | null;
  @field('category_id') categoryId!: string;
  @field('confidence') confidence!: number | null;
  @field('status') status!: 'categorized' | 'needs_review';
  @field('linked_transaction_id') linkedTransactionId!: string | null;
  @field('account_ref') accountRef!: string | null;      // ALWAYS source attribution
  @field('account_ref_type') accountRefType!: 'own_account' | 'none' | null;  // none = user said it's in no account of theirs; contacts live in counterparty_contact_id
  @field('counterparty_contact_id') counterpartyContactId!: string | null; // money-sent counterparty (fk → contacts)
  @field('bill_split_id') billSplitId!: string | null;   // reconciled original bill capture (fk → bill_splits)
  @field('capture_sources') captureSources!: string | null; // "<source>|<hash>" per line; null on pre-v4 rows
  @field('note') note!: string | null;
  @field('not_transfer') notTransfer!: boolean | null;
  @field('is_refund') isRefund!: boolean | null;
  @date('refund_for') refundFor!: Date | null; // when the payment it refunds was made; null = not known
  @field('merged_guess') mergedGuess!: string | null;
  @field('repayment') repayment!: string | null; // see RepaymentService
  @date('occurred_at') occurredAt!: Date;
  @readonly @date('created_at') createdAt!: Date;
  @readonly @date('updated_at') updatedAt!: Date;

  @relation('categories', 'category_id') category!: Category;
  @relation('own_accounts', 'account_ref') ownAccount?: OwnAccount;
  @relation('contacts', 'counterparty_contact_id') contact?: Contact;

  // ponytail: no sync system-key getters (isInternalTransfer/isMoneySent/isSettlement) —
  // @relation returns an async Relation in WatermelonDB 0.28, so sync access is always
  // undefined. Consumers must `await txn.category` and read `systemKey` (or filter by
  // categoryId). Add async getters only when a consumer needs them.
  get isUnparsed(): boolean {
    return this.amount === 0 || this.merchantRaw === '[unparsed]';
  }
}
