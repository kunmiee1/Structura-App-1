-- Private bucket for files uploaded inside workspaces (documents, images, chat attachments).
-- Not public: the server checks workspace access and hands out short-lived signed links.
-- No storage policies are added, so only the server (secret key) can read or write.
insert into storage.buckets (id, name, public, file_size_limit)
values ('workspace-files', 'workspace-files', false, 26214400)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit;
