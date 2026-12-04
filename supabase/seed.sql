-- Données locales neutres uniquement. Aucun client, achat, email ou secret fictif n'est créé.
insert into public.site_stats (id, projects, experience, collaborators, cities, clients, project_requests)
values (true, 0, 0, 0, 0, 0, 0)
on conflict (id) do nothing;
