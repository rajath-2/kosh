import { Model } from '@nozbe/watermelondb';
import { field, date, readonly, relation } from '@nozbe/watermelondb/decorators';
import type Category from './Category';

export default class Budget extends Model {
  static table = 'budgets';
  static associations = {
    categories: { type: 'belongs_to' as const, key: 'category_id' },
  };

  @field('category_id') categoryId!: string;
  @field('month') month!: string; // YYYY-MM
  @field('amount') amount!: number; // paise
  @readonly @date('created_at') createdAt!: Date;
  @readonly @date('updated_at') updatedAt!: Date;

  @relation('categories', 'category_id') category!: Category;
}
