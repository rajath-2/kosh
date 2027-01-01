import { appSchema, tableSchema } from '@nozbe/watermelondb';

export const schema = appSchema({
  version: 7,
  tables: [
    tableSchema({
      name: 'transactions',
      columns: [
        { name: 'raw_capture_text', type: 'string' },
        { name: 'capture_channel', type: 'string' }, // notification | sms | telegram_bot | manual_entry
        { name: 'secondary_capture_text', type: 'string', isOptional: true },
        { name: 'secondary_capture_channel', type: 'string', isOptional: true },
        { name: 'source_package', type: 'string' },
        { name: 'amount', type: 'number' },           // paise, integer
        { name: 'direction', type: 'string' },        // debit | credit
        { name: 'merchant_raw', type: 'string' },
        { name: 'upi_ref_no', type: 'string', isOptional: true, isIndexed: true },
        { name: 'category_id', type: 'string', isIndexed: true },
        { name: 'confidence', type: 'number', isOptional: true },
        { name: 'status', type: 'string', isIndexed: true }, // categorized | needs_review
        { name: 'linked_transaction_id', type: 'string', isOptional: true },
        { name: 'account_ref', type: 'string', isOptional: true },      // ALWAYS source attribution
        { name: 'account_ref_type', type: 'string', isOptional: true }, // own_account | none (user said so) — contacts live in counterparty_contact_id
        { name: 'counterparty_contact_id', type: 'string', isOptional: true, isIndexed: true }, // money-sent counterparty (fk → contacts)
        { name: 'bill_split_id', type: 'string', isOptional: true, isIndexed: true }, // reconciled original bill capture (fk → bill_splits)
        { name: 'notification_id', type: 'string', isOptional: true },
        // v4: one line per merged capture, "<source>|<text hash>" — any number of copies (app notif, UPI notif, SMS) merge into one row
        { name: 'capture_sources', type: 'string', isOptional: true },
        { name: 'note', type: 'string', isOptional: true }, // user's own words ("coffee powder"); never from capture
        { name: 'not_transfer', type: 'boolean', isOptional: true }, // v6: user said "not a transfer"; automatic pairing skips it
        { name: 'is_refund', type: 'boolean', isOptional: true },    // v6: a credit that lowers its category's spend
        { name: 'refund_for', type: 'number', isOptional: true },    // v7: when the payment it refunds was made; spending drops in that month
        { name: 'merged_guess', type: 'string', isOptional: true },  // v6: JSON MergedGuess: a copy merged without proof, kept so the user can split it off
        { name: 'repayment', type: 'string', isOptional: true },     // v6: '' = user said it isn't one; else JSON [{id, amount}] of receivables it paid
        { name: 'occurred_at', type: 'number', isIndexed: true },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'own_accounts',
      columns: [
        { name: 'label', type: 'string' },
        { name: 'account_tail', type: 'string', isOptional: true },
        { name: 'upi_vpa', type: 'string', isOptional: true },
        { name: 'type', type: 'string' }, // bank | wallet
        { name: 'opening_balance', type: 'number', isOptional: true }, // paise; balance = opening + credits - debits
        { name: 'opening_at', type: 'number', isOptional: true }, // v6: set by an SMS import; rows before it are already inside opening_balance
        { name: 'current_balance', type: 'number', isOptional: true },
        { name: 'balance_updated_at', type: 'number', isOptional: true },
        { name: 'linked_source_notification_package', type: 'string', isOptional: true },
        { name: 'linked_source_sms_sender', type: 'string', isOptional: true },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'categories',
      columns: [
        { name: 'name', type: 'string' },
        { name: 'system_key', type: 'string', isOptional: true }, // internal_transfer | money_sent | money_received | settlement | uncategorized | null
        { name: 'icon', type: 'string', isOptional: true }, // v6: MaterialIcons name picked by the user
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'contacts',
      columns: [
        { name: 'label', type: 'string' },
        { name: 'vpa_or_account_ref', type: 'string' },
        { name: 'default_category_id', type: 'string', isOptional: true }, // fk -> categories, seeded to money_sent
        { name: 'used_for_money_sent', type: 'boolean' },
        { name: 'used_for_bill_split', type: 'boolean' },
        { name: 'is_family', type: 'boolean' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'budgets',
      columns: [
        { name: 'category_id', type: 'string' },
        { name: 'month', type: 'string', isIndexed: true }, // YYYY-MM — canonical access path (Q.where('month', ...) every budgets screen load)
        { name: 'amount', type: 'number' }, // paise
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'category_merchant_map',
      columns: [
        { name: 'merchant_key', type: 'string' },
        { name: 'category_id', type: 'string' },
        { name: 'source', type: 'string' }, // user_correction | llm
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'bill_splits',
      columns: [
        { name: 'image_ref', type: 'string', isOptional: true },
        { name: 'total_amount', type: 'number' },
        { name: 'tax_amount', type: 'number', isOptional: true },
        { name: 'tip_amount', type: 'number', isOptional: true },
        { name: 'paid_by', type: 'string', isOptional: true },
        { name: 'paid_by_type', type: 'string', isOptional: true }, // own_account | me
        { name: 'occurred_at', type: 'number' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'bill_split_items',
      columns: [
        { name: 'bill_split_id', type: 'string' },
        { name: 'item_name', type: 'string' },
        { name: 'price', type: 'number' },
        { name: 'quantity', type: 'number' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'bill_split_item_assignments',
      columns: [
        { name: 'item_id', type: 'string' },
        { name: 'participant_id', type: 'string' },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'bill_split_participants',
      columns: [
        { name: 'bill_split_id', type: 'string' },
        { name: 'name', type: 'string' },
        { name: 'linked_contact_id', type: 'string', isOptional: true },
        { name: 'amount_owed', type: 'number', isOptional: true },
        { name: 'created_at', type: 'number' },
        { name: 'updated_at', type: 'number' },
      ],
    }),
    tableSchema({
      name: 'receivables', // "owed to me" tracker; never feeds spend/budgets/balances
      columns: [
        { name: 'person_name', type: 'string' },
        { name: 'contact_id', type: 'string', isOptional: true, isIndexed: true }, // fk -> contacts
        { name: 'amount', type: 'number' },          // paise
        { name: 'amount_repaid', type: 'number' },   // paise, 0..amount
        { name: 'note', type: 'string', isOptional: true },
        { name: 'source', type: 'string' },          // manual | bill_split
        { name: 'i_owe', type: 'boolean', isOptional: true }, // v6: true = I owe them; null/false = they owe me
        { name: 'bill_split_id', type: 'string', isOptional: true, isIndexed: true }, // fk -> bill_splits
        { name: 'created_at', type: 'number' },
        { name: 'settled_at', type: 'number', isOptional: true },
      ],
    }),
    tableSchema({
      name: 'capture_templates', // v4: message shapes learned from a model/user fill, so the next one parses without the model
      columns: [
        { name: 'source_key', type: 'string', isIndexed: true }, // SMS sender without DLT prefix (KOTAKD) or notification package
        { name: 'pattern', type: 'string' },                    // regex with an amount group and a merchant group
        { name: 'amount_first', type: 'boolean' },              // group order
        { name: 'direction', type: 'string' },                  // debit | credit
        { name: 'created_at', type: 'number' },
      ],
    }),
  ],
});
