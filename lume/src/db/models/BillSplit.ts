import { Model } from '@nozbe/watermelondb';
import { field, date, readonly, children } from '@nozbe/watermelondb/decorators';
import type { Query } from '@nozbe/watermelondb';
import type BillSplitItem from './BillSplitItem';
import type BillSplitParticipant from './BillSplitParticipant';

export default class BillSplit extends Model {
  static table = 'bill_splits';
  static associations = {
    bill_split_items: { type: 'has_many' as const, foreignKey: 'bill_split_id' },
    bill_split_participants: { type: 'has_many' as const, foreignKey: 'bill_split_id' },
  };

  @field('image_ref') imageRef!: string | null;
  @field('total_amount') totalAmount!: number;
  @field('tax_amount') taxAmount!: number | null;
  @field('tip_amount') tipAmount!: number | null;
  @field('paid_by') paidBy!: string | null;
  @field('paid_by_type') paidByType!: string | null; // own_account | me
  @date('occurred_at') occurredAt!: Date;
  @readonly @date('created_at') createdAt!: Date;
  @readonly @date('updated_at') updatedAt!: Date;

  @children('bill_split_items') items!: Query<BillSplitItem>;
  @children('bill_split_participants') participants!: Query<BillSplitParticipant>;
}
