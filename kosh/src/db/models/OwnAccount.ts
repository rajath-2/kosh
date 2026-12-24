import { Model } from '@nozbe/watermelondb';
import { field, date, readonly } from '@nozbe/watermelondb/decorators';

export default class OwnAccount extends Model {
  static table = 'own_accounts';
  @field('label') label!: string;
  @field('account_tail') accountTail!: string | null;
  @field('upi_vpa') upiVpa!: string | null;
  @field('type') type!: 'bank' | 'wallet';
  @field('opening_balance') openingBalance!: number | null;
  @date('opening_at') openingAt!: Date | null;
  @field('current_balance') currentBalance!: number | null;
  @date('balance_updated_at') balanceUpdatedAt!: Date | null;
  @field('linked_source_notification_package') linkedSourceNotificationPackage!: string | null;
  @field('linked_source_sms_sender') linkedSourceSmsSender!: string | null;
  @readonly @date('created_at') createdAt!: Date;
  @readonly @date('updated_at') updatedAt!: Date;
}
