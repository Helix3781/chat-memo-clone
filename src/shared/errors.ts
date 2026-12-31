/**
 * 错误码常量层（按原软件的错误码前缀域组织）。
 *
 * 取证来源：原软件主进程 bundle 中出现的具名错误码字面量 + 《01-功能清单》显式点名的错误码。
 * 形态与原软件一致：`snake_case` 字符串，前缀即「错误域」。
 *
 * 本文件为自动生成产物（脚本：scripts/generate-errors.mjs），请勿手工增删条目；
 * 如需新增，请同步更新 work/error-codes.seed.json 后重新生成。
 */

/** 全部错误码前缀域。 */
export const ERROR_CODE_DOMAINS = {
  /** `account_*` 错误域（15 个） */
  account: [
    'account_code_invalid',
    'account_email_invalid',
    'account_events_authentication_rejected',
    'account_events_disconnected',
    'account_events_listener_failed',
    'account_events_start_failed',
    'account_local_mcp_open_failed',
    'account_model_open_failed',
    'account_network_observation_failed',
    'account_remote_mcp_open_failed',
    'account_revalidation_failed',
    'account_scope_close_failed',
    'account_scope_identity_invalid',
    'account_scope_stale',
    'account_sender_rejected'
  ],
  /** `acknowledgement_*` 错误域（1 个） */
  acknowledgement: [
    'acknowledgement_failed'
  ],
  /** `api_*` 错误域（1 个） */
  api: [
    'api_rejected'
  ],
  /** `app_*` 错误域（1 个） */
  app: [
    'app_info_sender_rejected'
  ],
  /** `appearance_*` 错误域（6 个） */
  appearance: [
    'appearance_closed',
    'appearance_invalid',
    'appearance_read_failed',
    'appearance_sender_rejected',
    'appearance_temp_cleanup_failed',
    'appearance_write_failed'
  ],
  /** `application_*` 错误域（1 个） */
  application: [
    'application_menu_name_failed'
  ],
  /** `attachment_*` 错误域（2 个） */
  attachment: [
    'attachment_stage_cleanup_failed',
    'attachment_wrapper_unverified'
  ],
  /** `authentication_*` 错误域（1 个） */
  authentication: [
    'authentication_rejected'
  ],
  /** `background_*` 错误域（4 个） */
  background: [
    'background_notice_dispose_failed',
    'background_notice_failed',
    'background_notice_open_failed',
    'background_notice_save_failed'
  ],
  /** `batch_*` 错误域（2 个） */
  batch: [
    'batch_members_disk_scan_failed',
    'batch_members_history_read_failed'
  ],
  /** `browser_*` 错误域（56 个） */
  browser: [
    'browser_account_unavailable',
    'browser_binding_invalid',
    'browser_binding_not_saved',
    'browser_binding_revoked',
    'browser_binding_scope_invalid',
    'browser_binding_unavailable',
    'browser_change_listener_failed',
    'browser_clear_preview_expired',
    'browser_clear_preview_pending',
    'browser_clear_sync_pending',
    'browser_commit_unconfirmed',
    'browser_connection_closed',
    'browser_connection_sender_rejected',
    'browser_connection_unavailable',
    'browser_control_unavailable',
    'browser_conversation_id_invalid',
    'browser_failed',
    'browser_inventory_incomplete',
    'browser_navigation_request_invalid',
    'browser_navigation_sender_rejected',
    'browser_official_url_invalid',
    'browser_open_external_failed',
    'browser_open_window_failed',
    'browser_options_invalid',
    'browser_pair_expired',
    'browser_pair_failed',
    'browser_peer_close_listener_failed',
    'browser_platform_invalid',
    'browser_port_in_use',
    'browser_port_unavailable',
    'browser_protocol_failed',
    'browser_read_identity_mismatch',
    'browser_receiver_close_failed',
    'browser_receiver_closed',
    'browser_recovery_unavailable',
    'browser_removal_binding_mismatch',
    'browser_removal_failed',
    'browser_request_failed',
    'browser_request_timeout',
    'browser_request_unavailable',
    'browser_scope_close_failed',
    'browser_scope_closed',
    'browser_scope_invalid',
    'browser_scope_open_failed',
    'browser_scope_stale',
    'browser_source_failed',
    'browser_source_mismatch',
    'browser_source_request_failed',
    'browser_source_sync_failed',
    'browser_source_unavailable',
    'browser_state_listener_failed',
    'browser_store_closed',
    'browser_store_invalid',
    'browser_store_read_failed',
    'browser_store_root_invalid',
    'browser_store_target_invalid'
  ],
  /** `catalog_*` 错误域（4 个） */
  catalog: [
    'catalog_projection_failed',
    'catalog_read_failed',
    'catalog_rebuild_failed',
    'catalog_search_failed'
  ],
  /** `chatgpt_*` 错误域（5 个） */
  chatgpt: [
    'chatgpt_conversation_array_invalid',
    'chatgpt_conversation_id_invalid',
    'chatgpt_meta_invalid',
    'chatgpt_node_mismatch',
    'chatgpt_shard_list_invalid'
  ],
  /** `check_*` 错误域（2 个） */
  check: [
    'check_failed',
    'check_timeout'
  ],
  /** `checkout_*` 错误域（9 个） */
  checkout: [
    'checkout_origin_invalid',
    'checkout_response_invalid',
    'checkout_return_close_failed',
    'checkout_return_environment_invalid',
    'checkout_return_unavailable',
    'checkout_scope_invalid',
    'checkout_sender_rejected',
    'checkout_subscription_channel_required',
    'checkout_subscription_terms_required'
  ],
  /** `child_*` 错误域（1 个） */
  child: [
    'child_process_gone'
  ],
  /** `cleanup_*` 错误域（1 个） */
  cleanup: [
    'cleanup_failed'
  ],
  /** `close_*` 错误域（1 个） */
  close: [
    'close_timeout'
  ],
  /** `cloud_*` 错误域（8 个） */
  cloud: [
    'cloud_proxy_aborted',
    'cloud_proxy_candidate_timeout',
    'cloud_proxy_dial_failed',
    'cloud_proxy_dial_timeout',
    'cloud_proxy_request_aborted',
    'cloud_proxy_request_destroyed',
    'cloud_proxy_resolution_empty',
    'cloud_proxy_target_host_missing'
  ],
  /** `code_*` 错误域（2 个） */
  code: [
    'code_expired',
    'code_full'
  ],
  /** `connections_*` 错误域（8 个） */
  connections: [
    'connections_closed',
    'connections_invalid_fallback',
    'connections_partial_fallback',
    'connections_read_failed',
    'connections_read_fallback',
    'connections_root_invalid',
    'connections_target_invalid',
    'connections_write_failed'
  ],
  /** `conversation_*` 错误域（14 个） */
  conversation: [
    'conversation_history_invalid',
    'conversation_id_invalid',
    'conversation_list_activity_id_invalid',
    'conversation_list_activity_not_found',
    'conversation_list_commit_failed',
    'conversation_list_history_closed',
    'conversation_list_history_conflict',
    'conversation_list_history_failed',
    'conversation_list_listener_failed',
    'conversation_list_scope_closed',
    'conversation_list_sender_rejected',
    'conversation_list_unavailable',
    'conversation_unavailable',
    'conversation_web_thread_required'
  ],
  /** `creem_*` 错误域（2 个） */
  creem: [
    'creem_offer_refresh_failed',
    'creem_offer_response_invalid'
  ],
  /** `deepseek_*` 错误域（3 个） */
  deepseek: [
    'deepseek_conversation_mismatch',
    'deepseek_message_chain_invalid',
    'deepseek_meta_invalid'
  ],
  /** `desktop_*` 错误域（1 个） */
  desktop: [
    'desktop_sender_rejected'
  ],
  /** `device_*` 错误域（1 个） */
  device: [
    'device_identity_invalid'
  ],
  /** `diagnostics_*` 错误域（1 个） */
  diagnostics: [
    'diagnostics_directory_sender_rejected'
  ],
  /** `direct_*` 错误域（1 个） */
  direct: [
    'direct_connect_failed'
  ],
  /** `disk_*` 错误域（1 个） */
  disk: [
    'disk_full'
  ],
  /** `download_*` 错误域（1 个） */
  download: [
    'download_failed'
  ],
  /** `email_*` 错误域（1 个） */
  email: [
    'email_unavailable'
  ],
  /** `entitlement_*` 错误域（12 个） */
  entitlement: [
    'entitlement_cache_closed',
    'entitlement_cache_read_failed',
    'entitlement_cache_root_invalid',
    'entitlement_cache_unavailable',
    'entitlement_cache_write_failed',
    'entitlement_origin_invalid',
    'entitlement_scope_close_failed',
    'entitlement_scope_stale',
    'entitlement_scope_start_failed',
    'entitlement_sender_rejected',
    'entitlement_sync_pending',
    'entitlement_view_listener_failed'
  ],
  /** `environment_*` 错误域（1 个） */
  environment: [
    'environment_unavailable'
  ],
  /** `event_*` 错误域（2 个） */
  event: [
    'event_rejected',
    'event_too_large'
  ],
  /** `gemini_*` 错误域（2 个） */
  gemini: [
    'gemini_activity_file_invalid',
    'gemini_meta_invalid'
  ],
  /** `grok_*` 错误域（2 个） */
  grok: [
    'grok_history_source_unavailable',
    'grok_sync_state_invalid'
  ],
  /** `host_*` 错误域（1 个） */
  host: [
    'host_conflict'
  ],
  /** `import_*` 错误域（9 个） */
  import: [
    'import_batch_invalid',
    'import_disk_full',
    'import_entry_corrupt',
    'import_entry_missing',
    'import_entry_too_large',
    'import_file_invalid',
    'import_incomplete',
    'import_no_conversations',
    'import_source_invalid'
  ],
  /** `ingestion_*` 错误域（3 个） */
  ingestion: [
    'ingestion_history_forget_failed',
    'ingestion_history_remove_failed',
    'ingestion_history_write_failed'
  ],
  /** `initial_*` 错误域（1 个） */
  initial: [
    'initial_source_sync_failed'
  ],
  /** `install_*` 错误域（2 个） */
  install: [
    'install_failed',
    'install_journey_unavailable'
  ],
  /** `interop_*` 错误域（6 个） */
  interop: [
    'interop_guide_closed',
    'interop_guide_invalid_fallback',
    'interop_guide_read_failed',
    'interop_guide_root_invalid',
    'interop_guide_sender_rejected',
    'interop_guide_write_failed'
  ],
  /** `inventory_*` 错误域（1 个） */
  inventory: [
    'inventory_incomplete'
  ],
  /** `io_*` 错误域（1 个） */
  io: [
    'io_error'
  ],
  /** `legacy_*` 错误域（2 个） */
  legacy: [
    'legacy_pending_activity_settle_failed',
    'legacy_pending_cleanup_failed'
  ],
  /** `library_*` 错误域（21 个） */
  library: [
    'library_attachment_archive_retry',
    'library_attachment_path_invalid',
    'library_attachment_path_mismatch',
    'library_attachment_target_changed',
    'library_attachment_target_invalid',
    'library_image_asset_pointer_invalid',
    'library_image_blob_missing',
    'library_image_decode_timeout',
    'library_image_decoder_close_failed',
    'library_image_decoder_closed',
    'library_image_decoder_unavailable',
    'library_image_format_mismatch',
    'library_image_path_mismatch',
    'library_image_source_unavailable',
    'library_image_write_failed',
    'library_inventory_partial',
    'library_media_protocol_unregister_failed',
    'library_media_transport_closed',
    'library_save_failed',
    'library_sender_rejected',
    'library_session_closed'
  ],
  /** `list_*` 错误域（2 个） */
  list: [
    'list_failed',
    'list_unavailable'
  ],
  /** `local_*` 错误域（20 个） */
  local: [
    'local_mcp_abandon_failed',
    'local_mcp_access_update_failed',
    'local_mcp_close_failed',
    'local_mcp_closed',
    'local_mcp_commit_failed',
    'local_mcp_http_failed',
    'local_mcp_list_failed',
    'local_mcp_listener_failed',
    'local_mcp_notification_close_failed',
    'local_mcp_notification_failed',
    'local_mcp_protocol_close_failed',
    'local_mcp_protocol_failed',
    'local_mcp_recall_failed',
    'local_mcp_refresh_failed',
    'local_mcp_request_failed',
    'local_mcp_request_invalid',
    'local_mcp_sender_rejected',
    'local_mcp_settings_failed',
    'local_mcp_start_cleanup_failed',
    'local_mcp_start_failed'
  ],
  /** `main_*` 错误域（1 个） */
  main: [
    'main_window_target_invalid'
  ],
  /** `market_*` 错误域（1 个） */
  market: [
    'market_unknown'
  ],
  /** `metadata_*` 错误域（1 个） */
  metadata: [
    'metadata_unavailable'
  ],
  /** `model_*` 错误域（1 个） */
  model: [
    'model_operation_id_invalid'
  ],
  /** `native_*` 错误域（1 个） */
  native: [
    'native_menu_update_failed'
  ],
  /** `network_*` 错误域（3 个） */
  network: [
    'network_failed',
    'network_observation_incomplete',
    'network_unavailable'
  ],
  /** `notification_*` 错误域（1 个） */
  notification: [
    'notification_not_supported'
  ],
  /** `onboarding_*` 错误域（11 个） */
  onboarding: [
    'onboarding_action_invalid',
    'onboarding_binding_scope_invalid',
    'onboarding_closed',
    'onboarding_evidence_unavailable',
    'onboarding_invalid_fallback',
    'onboarding_read_failed',
    'onboarding_root_invalid',
    'onboarding_sender_rejected',
    'onboarding_step_not_ready',
    'onboarding_target_invalid',
    'onboarding_write_failed'
  ],
  /** `open_*` 错误域（3 个） */
  open: [
    'open_diagnostics_directory_failed',
    'open_external_failed',
    'open_failed'
  ],
  /** `pause_*` 错误域（1 个） */
  pause: [
    'pause_count_persist_failed'
  ],
  /** `payment_*` 错误域（1 个） */
  payment: [
    'payment_unavailable'
  ],
  /** `prepare_*` 错误域（1 个） */
  prepare: [
    'prepare_failed'
  ],
  /** `prepared_*` 错误域（2 个） */
  prepared: [
    'prepared_conflict',
    'prepared_not_found'
  ],
  /** `pro_*` 错误域（11 个） */
  pro: [
    'pro_code_sender_rejected',
    'pro_presentation_closed',
    'pro_presentation_country_observation_failed',
    'pro_presentation_delivered_interop_required',
    'pro_presentation_empty',
    'pro_presentation_origin_invalid',
    'pro_presentation_refresh_failed',
    'pro_presentation_request_invalid',
    'pro_presentation_response_invalid',
    'pro_presentation_sender_rejected',
    'pro_presentation_too_large'
  ],
  /** `proof_*` 错误域（1 个） */
  proof: [
    'proof_rejected'
  ],
  /** `queue_*` 错误域（3 个） */
  queue: [
    'queue_expired',
    'queue_read_failed',
    'queue_write_failed'
  ],
  /** `quit_*` 错误域（1 个） */
  quit: [
    'quit_request_invalid'
  ],
  /** `rate_*` 错误域（1 个） */
  rate: [
    'rate_limited'
  ],
  /** `recall_*` 错误域（8 个） */
  recall: [
    'recall_abandon_failed',
    'recall_activity_id_invalid',
    'recall_activity_invalid',
    'recall_activity_not_found',
    'recall_commit_failed',
    'recall_failed',
    'recall_listener_failed',
    'recall_sender_rejected'
  ],
  /** `remote_*` 错误域（13 个） */
  remote: [
    'remote_caller_presentation_failed',
    'remote_delivery_finalize_failed',
    'remote_listener_failed',
    'remote_mcp_cache_invalid',
    'remote_mcp_cache_read_failed',
    'remote_mcp_cache_too_large',
    'remote_mcp_cache_write_failed',
    'remote_mcp_request_invalid',
    'remote_mcp_sender_rejected',
    'remote_mcp_unavailable',
    'remote_metadata_refresh_failed',
    'remote_output_missing',
    'remote_source_refresh_failed'
  ],
  /** `renderer_*` 错误域（1 个） */
  renderer: [
    'renderer_gone'
  ],
  /** `response_*` 错误域（1 个） */
  response: [
    'response_rejected'
  ],
  /** `result_*` 错误域（1 个） */
  result: [
    'result_too_large'
  ],
  /** `return_*` 错误域（1 个） */
  return: [
    'return_unavailable'
  ],
  /** `saving_*` 错误域（2 个） */
  saving: [
    'saving_intent_invalid',
    'saving_source_unavailable'
  ],
  /** `schema_*` 错误域（1 个） */
  schema: [
    'schema_rejected'
  ],
  /** `scope_*` 错误域（3 个） */
  scope: [
    'scope_close_step_failed',
    'scope_open_failed',
    'scope_rejected'
  ],
  /** `search_*` 错误域（1 个） */
  search: [
    'search_query_invalid'
  ],
  /** `session_*` 错误域（4 个） */
  session: [
    'session_expired',
    'session_failed',
    'session_root_invalid',
    'session_vault_failed'
  ],
  /** `shutdown_*` 错误域（1 个） */
  shutdown: [
    'shutdown_failed'
  ],
  /** `socks_*` 错误域（2 个） */
  socks: [
    'socks_handshake_failed',
    'socks_proxy_connect_failed'
  ],
  /** `socks4_*` 错误域（1 个） */
  socks4: [
    'socks4_ipv4_lookup_failed'
  ],
  /** `source_*` 错误域（18 个） */
  source: [
    'source_discovery_failed',
    'source_id_invalid',
    'source_missing',
    'source_observation_incomplete',
    'source_observation_spool_close_failed',
    'source_scan_cache_cleanup_failed',
    'source_scan_cache_expired',
    'source_scan_cache_invalid',
    'source_scan_cache_read_failed',
    'source_scan_cache_remove_failed',
    'source_scan_cache_root_invalid',
    'source_scan_cache_write_failed',
    'source_scan_failed',
    'source_sync_closed',
    'source_sync_failed',
    'source_sync_state_read_failed',
    'source_sync_state_write_failed',
    'source_unavailable'
  ],
  /** `sources_*` 错误域（1 个） */
  sources: [
    'sources_unavailable'
  ],
  /** `startup_*` 错误域（17 个） */
  startup: [
    'startup_cleanup_failed',
    'startup_closed',
    'startup_disable_unconfirmed',
    'startup_enable_unconfirmed',
    'startup_enabled_invalid',
    'startup_failed',
    'startup_operation_failed',
    'startup_platform_read_failed',
    'startup_platform_set_failed',
    'startup_platform_state_invalid',
    'startup_root_invalid',
    'startup_sender_rejected',
    'startup_settings_open_failed',
    'startup_settings_unavailable',
    'startup_state_invalid',
    'startup_state_read_failed',
    'startup_state_write_failed'
  ],
  /** `status_*` 错误域（1 个） */
  status: [
    'status_unavailable'
  ],
  /** `storage_*` 错误域（1 个） */
  storage: [
    'storage_failed'
  ],
  /** `subscription_*` 错误域（1 个） */
  subscription: [
    'subscription_consent_required'
  ],
  /** `support_*` 错误域（6 个） */
  support: [
    'support_contact_empty',
    'support_contact_origin_invalid',
    'support_contact_request_invalid',
    'support_contact_sender_rejected',
    'support_contact_too_large',
    'support_contact_unavailable'
  ],
  /** `system_*` 错误域（1 个） */
  system: [
    'system_language_unavailable'
  ],
  /** `takeover_*` 错误域（1 个） */
  takeover: [
    'takeover_rejected'
  ],
  /** `taking_*` 错误域（1 个） */
  taking: [
    'taking_preference_invalid'
  ],
  /** `telemetry_*` 错误域（3 个） */
  telemetry: [
    'telemetry_event_owner_rejected',
    'telemetry_ipc_rejected',
    'telemetry_sender_rejected'
  ],
  /** `tray_*` 错误域（13 个） */
  tray: [
    'tray_content_height_invalid',
    'tray_dispose_failed',
    'tray_height_invalid',
    'tray_icon_empty',
    'tray_icon_requires_transparency',
    'tray_open_external_failed',
    'tray_renderer_gone',
    'tray_sender_rejected',
    'tray_unavailable',
    'tray_window_dispose_failed',
    'tray_window_open_failed',
    'tray_work_area_invalid',
    'tray_work_area_too_small'
  ],
  /** `turn_*` 错误域（1 个） */
  turn: [
    'turn_aborted'
  ],
  /** `ui_*` 错误域（6 个） */
  ui: [
    'ui_locale_closed',
    'ui_locale_invalid',
    'ui_locale_listener_failed',
    'ui_locale_read_failed',
    'ui_locale_sender_rejected',
    'ui_locale_write_failed'
  ],
  /** `update_*` 错误域（2 个） */
  update: [
    'update_recovery_failed',
    'update_restart_after_failure'
  ],
  /** `updater_*` 错误域（33 个） */
  updater: [
    'updater_ack_write_failed',
    'updater_announcement_id_invalid',
    'updater_cancelled',
    'updater_check_failed',
    'updater_check_unavailable',
    'updater_close_connections_failed',
    'updater_closed',
    'updater_current_version_invalid',
    'updater_dependency_error',
    'updater_dependency_warning',
    'updater_dialog_request_invalid',
    'updater_download_failed',
    'updater_import_failed',
    'updater_install_failed',
    'updater_native_or_dependency_error',
    'updater_notice_invalid',
    'updater_notice_write_failed',
    'updater_observation_write_failed',
    'updater_restart_required',
    'updater_sender_rejected',
    'updater_start_failed',
    'updater_state_ack_invalid',
    'updater_state_attempt_invalid',
    'updater_state_invalid',
    'updater_state_notice_invalid',
    'updater_state_read_failed',
    'updater_state_too_large',
    'updater_state_version_invalid',
    'updater_subscriber_failed',
    'updater_system_notice_close_failed',
    'updater_system_notice_failed',
    'updater_system_notice_open_failed',
    'updater_transport_rejected'
  ],
  /** `user_*` 错误域（2 个） */
  user: [
    'user_environment_listener_failed',
    'user_environment_sender_rejected'
  ],
  /** `window_*` 错误域（2 个） */
  window: [
    'window_appearance_update_failed',
    'window_create_failed'
  ],
  /** `write_*` 错误域（1 个） */
  write: [
    'write_incomplete'
  ]
} as const

export type ErrorCodeDomain = keyof typeof ERROR_CODE_DOMAINS

/** 展平后的全部错误码。 */
export const ERROR_CODES: readonly string[] = Object.freeze(
  Object.values(ERROR_CODE_DOMAINS).flat()
)

/** 全部错误码的集合，用于快速判重。 */
export const ERROR_CODE_SET: ReadonlySet<string> = new Set(ERROR_CODES)

/** 某个错误码是否属于指定域。 */
export function isErrorCodeInDomain(code: string, domain: ErrorCodeDomain): boolean {
  return (ERROR_CODE_DOMAINS[domain] as readonly string[]).includes(code)
}

/** 取错误码的前缀域。 */
export function errorCodeDomain(code: string): ErrorCodeDomain | null {
  const prefix = code.split('_')[0]
  return prefix in ERROR_CODE_DOMAINS ? (prefix as ErrorCodeDomain) : null
}

/** 结构化错误载荷，主进程 → renderer 统一使用。 */
export interface IpcErrorPayload {
  code: string
  message: string
  domain?: ErrorCodeDomain
  details?: Record<string, unknown>
}

/** 判定一个值是否为已知错误码。 */
export function isKnownErrorCode(code: string): boolean {
  return ERROR_CODE_SET.has(code)
}
