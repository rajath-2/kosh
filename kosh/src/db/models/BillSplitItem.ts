import { Model } from '@nozbe/watermelondb';
import { field, date, readonly, relation, children } from '@nozbe/watermelondb/decorators';
import type { Query } from '@nozbe/watermelondb';
import type BillSplit from './BillSplit';
import type BillSplitItemAssignment from './BillSplitItemAssignment';

export default class BillSplitItem extends Model {
  static table = 'bill_split_items';
  static associations = {
    bill_splits: { type: 'belongs_to' as const, key: 'bill_split_id' },
    bill_split_item_assignments: { type: 'has_many' as const, foreignKey: 'item_id' },
  };

  @field('bill_split_id') billSplitId!: string;
  @field('item_name') itemName!: string;
  @field('price') price!: number;
  @field('quantity') quantity!: number;
  @readonly @date('created_at') createdAt!: Date;
  @readonly @date('updated_at') updatedAt!: Date;

  @relation('bill_splits', 'bill_split_id') billSplit!: BillSplit;
  @children('bill_split_item_assignments') assignments!: Query<BillSplitItemAssignment>;
}
