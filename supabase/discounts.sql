-- Discounts. Run once in Supabase: SQL Editor > New query > paste > Run. Safe to run again.
-- Needs schema.sql first (for is_admin). Codes are set on the admin page, never in this public file.
create table if not exists discount_types (
  name       text primary key check (char_length(name) between 1 and 30),
  sort       int   not null default 0,
  amount_off int   not null default 0 check (amount_off >= 0),  -- per item; 0 = staff type the amount on the order
  code       text  not null default '',                         -- website code; blank = not offered online
  items      jsonb not null default '[]'                        -- menu item ids the discount applies to
);
-- name is the customer's name in lower case, matching how orders are grouped
create table if not exists customer_tags (
  name text primary key,
  type text not null references discount_types(name) on update cascade on delete cascade
);

alter table discount_types enable row level security;
alter table customer_tags  enable row level security;
drop policy if exists "staff read"  on discount_types;
drop policy if exists "admin write" on discount_types;
drop policy if exists "staff read"  on customer_tags;
drop policy if exists "admin write" on customer_tags;
create policy "staff read"  on discount_types for select to authenticated using (true);
create policy "admin write" on discount_types for all    to authenticated using (is_admin()) with check (is_admin());
create policy "staff read"  on customer_tags  for select to authenticated using (true);
create policy "admin write" on customer_tags  for all    to authenticated using (is_admin()) with check (is_admin());

-- The public website cannot read the tables. It can only ask which items have an online discount, and try a code.
create or replace function public_discount_items() returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(distinct i), '[]'::jsonb)
  from discount_types d, jsonb_array_elements_text(d.items) i
  where d.code <> '' and d.amount_off > 0;
$$;
create or replace function check_discount_code(p_code text) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('name', name, 'off', amount_off, 'items', items)
  from discount_types
  where code <> '' and amount_off > 0 and upper(code) = upper(trim(p_code))
  order by sort limit 1;
$$;
grant execute on function public_discount_items() to anon, authenticated;
grant execute on function check_discount_code(text) to anon, authenticated;

insert into discount_types (name, sort, amount_off, items) values
  ('Student',   1, 20000, '["chicken","burger","Bolognaise 200g","Chilli Con Carne Set","Cottage Pie & 1 side"]'),
  ('Friend',    2, 0, '[]'),
  ('Colleague', 3, 0, '[]'),
  ('Other',     4, 0, '[]')
on conflict do nothing;
