import { Model } from '@nozbe/watermelondb';
import { field, date, readonly, relation } from '@nozbe/watermelondb/decorators';
import type BillSplit from './BillSplit';
import type Contact from './Contact';

export default class BillSplitParticipant extends Model {
  static table = 'bill_split_participants';
  static associations = {
    bill_splits: { type: 'belongs_to' as const, key: 'bill_split_id' },
    contacts: { type: 'belongs_to' as const, key: 'linked_contact_id' },
  };

  @field('bill_split_id') billSplitId!: string;
  @field('name') name!: string;
  @field('linked_contact_id') linkedContactId!: string | null;
  @field('amount_owed') amountOwed!: number | null;
  @readonly @date('created_at') createdAt!: Date;
  @readonly @date('updated_at') updatedAt!: Date;

  @relation('bill_splits', 'bill_split_id') billSplit!: BillSplit;
  @relation('contacts', 'linked_contact_id') linkedContact?: Contact;
}
