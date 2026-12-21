-- Public smoke test for a new project. Never store app data here.
create table public.todos (id integer primary key, title text not null);
alter table public.todos enable row level security;
revoke all on public.todos from anon, authenticated;
grant select on public.todos to anon, authenticated;
create policy read_demo on public.todos for select to anon, authenticated using (true);
insert into public.todos (id, title) values (1, 'Acorn Arithmetic connected');
