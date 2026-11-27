import { Model } from '@nozbe/watermelondb';
import { field, readonly, date } from '@nozbe/watermelondb/decorators';

export default class CaptureTemplate extends Model {
  static table = 'capture_templates';

  @field('source_key') sourceKey!: string;
  @field('pattern') pattern!: string;
  @field('amount_first') amountFirst!: boolean;
  @field('direction') direction!: 'debit' | 'credit';
  @readonly @date('created_at') createdAt!: Date;
}
