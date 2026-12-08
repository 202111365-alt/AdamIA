begin;

alter table public.adam_resources
  drop constraint adam_resources_type_check,
  add constraint adam_resources_type_check
    check (type in ('PDF', 'Word', 'PowerPoint', 'Excel', 'Video', 'Enlace', 'Nota')),
  add column attachment_path text,
  add column attachment_name text,
  add constraint adam_resources_attachment_check check (
    (attachment_path is null and attachment_name is null)
    or (
      attachment_path is not null and attachment_name is not null and url is null
      and char_length(btrim(attachment_name)) between 1 and 255
      and split_part(attachment_path, '/', 1) = user_id::text
      and split_part(attachment_path, '/', 2) = id::text
      and attachment_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}[.][a-z0-9]+$'
      and case type
        when 'PDF' then attachment_path ~ '[.]pdf$'
        when 'Word' then attachment_path ~ '[.]docx?$'
        when 'PowerPoint' then attachment_path ~ '[.]pptx?$'
        when 'Excel' then attachment_path ~ '[.]xlsx?$'
        when 'Video' then attachment_path ~ '[.](mp4|webm|mov)$'
        else false
      end
    )
  );

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('adam-study-resources', 'adam-study-resources', false, 52428800, array[
  'application/pdf', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'video/mp4', 'video/webm', 'video/quicktime'
]);

create policy adam_resource_files_read on storage.objects for select to authenticated
  using (
    bucket_id = 'adam-study-resources'
    and split_part(name, '/', 1) = (select adam_private.urp_user_id())::text
  );

create policy adam_resource_files_upload on storage.objects for insert to authenticated
  with check (
    bucket_id = 'adam-study-resources'
    and split_part(name, '/', 1) = (select adam_private.urp_user_id())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}[.](pdf|docx?|pptx?|xlsx?|mp4|webm|mov)$'
  );

-- Remove orphaned uploads without invalidating a resource that still references the file.
create policy adam_resource_files_remove on storage.objects for delete to authenticated
  using (
    bucket_id = 'adam-study-resources'
    and split_part(name, '/', 1) = (select adam_private.urp_user_id())::text
    and not exists (
      select 1 from public.adam_resources resource
      where resource.user_id = (select adam_private.urp_user_id())
        and resource.attachment_path = objects.name
    )
  );

notify pgrst, 'reload schema';
commit;
