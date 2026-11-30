-- A deleted deal stays in the table (hidden everywhere) so the Unleashed and portal imports do not create it again.
alter table crm_deals add column if not exists deleted_at timestamptz, add column if not exists deleted_by text;
