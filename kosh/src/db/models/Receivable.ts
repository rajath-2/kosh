import { Model } from '@nozbe/watermelondb';
import { field, date, readonly } from '@nozbe/watermelondb/decorators';

export default class Receivable extends Model {
  static table = 'receivables';
  static associations = {
    contacts: { type: 'belongs_to' as const, key: 'contact_id' },
    bill_splits: { type: 'belongs_to' as const, key: 'bill_split_id' },
  };

  @field('person_name') personName!: string;
  @field('contact_id') contactId!: string | null;
  @field('amount') amount!: number; // paise
  @field('amount_repaid') amountRepaid!: number; // paise
  @field('note') note!: string | null;
  @field('i_owe') iOwe!: boolean | null;
  @field('source') source!: 'manual' | 'bill_split';
  @field('bill_split_id') billSplitId!: string | null;
  @readonly @date('created_at') createdAt!: Date;
  @date('settled_at') settledAt!: Date | null;
}
