import { Model } from '@nozbe/watermelondb';
import { field, date, readonly, relation } from '@nozbe/watermelondb/decorators';
import type BillSplitItem from './BillSplitItem';
import type BillSplitParticipant from './BillSplitParticipant';

export default class BillSplitItemAssignment extends Model {
  static table = 'bill_split_item_assignments';
  static associations = {
    bill_split_items: { type: 'belongs_to' as const, key: 'item_id' },
    bill_split_participants: { type: 'belongs_to' as const, key: 'participant_id' },
  };

  @field('item_id') itemId!: string;
  @field('participant_id') participantId!: string;
  @readonly @date('created_at') createdAt!: Date;
  @readonly @date('updated_at') updatedAt!: Date;

  @relation('bill_split_items', 'item_id') item!: BillSplitItem;
  @relation('bill_split_participants', 'participant_id') participant!: BillSplitParticipant;
}
