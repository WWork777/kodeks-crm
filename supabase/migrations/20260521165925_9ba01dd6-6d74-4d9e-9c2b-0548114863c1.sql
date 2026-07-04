create index if not exists idx_tasks_board_created_at on public.tasks (board_id, created_at desc);
create index if not exists idx_tasks_board_status_created_at on public.tasks (board_id, status, created_at desc);
create index if not exists idx_tasks_assignee_created_at on public.tasks (assignee_id, created_at desc);
create index if not exists idx_task_statuses_board_position on public.task_statuses (board_id, position);
create index if not exists idx_task_boards_team_position_created_at on public.task_boards (team_id, position, created_at);

create index if not exists idx_leads_pipeline_stage_created_at on public.leads (pipeline_id, stage, created_at desc);
create index if not exists idx_leads_responsible_created_at on public.leads (responsible_id, created_at desc);
create index if not exists idx_deals_pipeline_stage_created_at on public.deals (pipeline_id, stage, created_at desc);
create index if not exists idx_deals_responsible_created_at on public.deals (responsible_id, created_at desc);

create index if not exists idx_crm_pipelines_team_type_position on public.crm_pipelines (team_id, entity_type, position);
create index if not exists idx_crm_stages_pipeline_archived_position on public.crm_stages (pipeline_id, archived, position);