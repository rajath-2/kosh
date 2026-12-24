import { Model } from '@nozbe/watermelondb';
import { field, date, readonly } from '@nozbe/watermelondb/decorators';

export type SystemKey = 'internal_transfer' | 'money_sent' | 'money_received' | 'settlement' | 'uncategorized' | null;

export default class Category extends Model {
  static table = 'categories';
  @field('name') name!: string;
  @field('system_key') systemKey!: SystemKey;
  @field('icon') icon!: string | null;
  @readonly @date('created_at') createdAt!: Date;
  @readonly @date('updated_at') updatedAt!: Date;

  get isSystem(): boolean { return this.systemKey !== null; }
}
