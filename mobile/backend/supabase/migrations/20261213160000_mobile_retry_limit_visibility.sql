create or replace function public.mobile_snapshot() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid := lynxr_mobile_private.owner();
begin
 return jsonb_build_object('enabled',(select enabled from lynxr_mobile_private.settings where id),
 'deletionPending',exists(select 1 from public.lynxr_mobile_deletions where creator_id=u),
 'allowance',public.allowance_state(u),
 'brands',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'description',description)) from public.lynxr_mobile_brands where creator_id=u),'[]'::jsonb),
 'jobs',coalesce((select jsonb_agg(jsonb_build_object('id',id::text,'mobile',true,'sourceUrl',source_url,'brandId',nullif(brand_id,''),'brandName',brand_snapshot->>'name','status',status,'addedAt',created_at,'noteKind','mobile','note',error_code,'retryable',status='error' and attempt<3) || coalesce(result,'{}'::jsonb) order by created_at desc) from public.lynxr_mobile_jobs where creator_id=u),'[]'::jsonb));
end $$;
