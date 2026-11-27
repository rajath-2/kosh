import { Model } from '@nozbe/watermelondb';
import { field, date, readonly, relation } from '@nozbe/watermelondb/decorators';
import type Category from './Category';

export default class CategoryMerchantMap extends Model {
  static table = 'category_merchant_map';
  static associations = {
    categories: { type: 'belongs_to' as const, key: 'category_id' },
  };

  @field('merchant_key') merchantKey!: string;
  @field('category_id') categoryId!: string;
  @field('source') source!: string; // user_correction | llm
  @readonly @date('created_at') createdAt!: Date;
  @readonly @date('updated_at') updatedAt!: Date;

  @relation('categories', 'category_id') category!: Category;
}
