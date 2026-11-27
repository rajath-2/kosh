import { Model } from '@nozbe/watermelondb';
import { field, date, readonly, relation } from '@nozbe/watermelondb/decorators';
import type Category from './Category';

export default class Contact extends Model {
  static table = 'contacts';
  static associations = {
    categories: { type: 'belongs_to' as const, key: 'default_category_id' },
  };

  @field('label') label!: string;
  @field('vpa_or_account_ref') vpaOrAccountRef!: string;
  @field('default_category_id') defaultCategoryId!: string | null;
  @field('used_for_money_sent') usedForMoneySent!: boolean;
  @field('used_for_bill_split') usedForBillSplit!: boolean;
  @field('is_family') isFamily!: boolean;
  @readonly @date('created_at') createdAt!: Date;
  @readonly @date('updated_at') updatedAt!: Date;

  @relation('categories', 'default_category_id') defaultCategory?: Category;
}
