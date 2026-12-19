export type Priority = 'critical' | 'high' | 'medium' | 'low';
export type ResourceStatus = 'operational' | 'standby' | 'degraded' | 'failed';
export type EventStatus = 'draft' | 'planned' | 'active' | 'completed' | 'archived';

export type ResourceCategory =
  | 'infrastructure'
  | 'electricity'
  | 'internet'
  | 'water'
  | 'food'
  | 'furniture'
  | 'equipment'
  | 'staff'
  | 'mentors'
  | 'judges'
  | 'volunteers'
  | 'transportation'
  | 'rooms'
  | 'emergency';

export interface User {
  id: number;
  name: string;
  email: string;
  organisation: string;
  is_demo: boolean;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface EventItem {
  id: number;
  user_id: number;
  name: string;
  category: string;
  description: string;
  status: EventStatus;
  event_date: string;
  end_date: string | null;
  start_time: string;
  end_time: string;
  expected_participants: number;
  venue_name: string;
  venue_capacity: number;
  rooms_count: number;
  organiser_name: string;
  organiser_email: string;
  organiser_phone: string;
  created_at: string;
  updated_at: string;
  resource_count: number;
  activity_count: number;
  participant_count: number;
  resilience_score: number | null;
}

export interface Resource {
  id: number;
  event_id: number;
  name: string;
  category: ResourceCategory;
  description: string;
  unit: string;
  available_quantity: number;
  required_quantity: number;
  allocated_quantity: number;
  status: ResourceStatus;
  priority: Priority;
  location: string;
  is_backup: boolean;
  backup_for: ResourceCategory | null;
  notes: string;
}

export interface Activity {
  id: number;
  event_id: number;
  name: string;
  description: string;
  room: string;
  start_time: string;
  end_time: string;
  priority: Priority;
  expected_attendance: number;
  duration_minutes: number;
}

export interface Dependency {
  id: number;
  event_id: number;
  source_type: 'resource' | 'activity';
  source_id: number;
  target_type: 'resource' | 'activity';
  target_id: number;
  dependency_type: 'supports' | 'requires' | 'precedes';
  strength: number;
  note: string;
  source_name: string;
  target_name: string;
}

export interface Participant {
  id: number;
  event_id: number;
  name: string;
  email: string;
  role: 'attendee' | 'mentor' | 'judge' | 'staff' | 'volunteer' | 'organiser' | 'speaker';
  team_name: string;
  assigned_room: string;
  checked_in: boolean;
  notes: string;
  created_at: string;
}

export interface Floor {
  id: number;
  event_id: number;
  name: string;
  level: number;
  width_m: number;
  depth_m: number;
  height_m: number;
  floor_plan_filename: string | null;
  floor_plan_mime: string | null;
  floor_plan_opacity: number;
  notes: string;
}

export interface VenueDoor {
  wall: 'north' | 'south' | 'east' | 'west';
  offset: number;
  width: number;
}

export interface VenueRoom {
  id: number;
  event_id: number;
  floor_id: number;
  resource_id: number | null;
  name: string;
  room_type: string;
  x: number;
  y: number;
  width: number;
  depth: number;
  height: number;
  rotation: number;
  capacity: number;
  doors: VenueDoor[];
  color: string;
  notes: string;
}

export interface VenueObject {
  id: number;
  event_id: number;
  floor_id: number;
  room_id: number | null;
  resource_id: number | null;
  name: string;
  object_type: string;
  x: number;
  y: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  rotation: number;
  quantity: number;
  metadata_json: Record<string, unknown>;
}

export interface VenueLayout {
  floors: Floor[];
  rooms: VenueRoom[];
  objects: VenueObject[];
}

export interface Scenario {
  id: number;
  event_id: number;
  name: string;
  description: string;
  target_resource_ids: number[];
  severity: number;
  duration_minutes: number;
  activated_backup_ids: number[];
  created_at: string;
}

export interface SimulationResult {
  scenario_name: string;
  target_resource_ids: number[];
  target_names: string[];
  severity: number;
  start_time?: string | null;
  duration_minutes: number;
  activated_backup_ids: number[];
  overall_state: 'normal' | 'failure' | 'recovery';
  summary: string;
  impact_score: number;
  affected_counts: {
    resources: number;
    activities: number;
    rooms: number;
    total_activities: number;
    total_resources: number;
    activity_states: Record<string, number>;
  };
  affected_activity_ids: number[];
  affected_resource_ids: number[];
  affected_rooms: Array<{
    room: string;
    max_impact: number;
    affected_activities: string[];
    state: string;
    resource_id?: number;
  }>;
  resource_impacts: Record<string, number>;
  activity_impacts: Record<string, number>;
  resource_states: Array<{
    id: number;
    name: string;
    category: string;
    priority: string;
    location: string;
    is_backup: boolean;
    impact: number;
    effective_impact: number;
    state: string;
    is_target: boolean;
    backup_active: boolean;
    status: string;
  }>;
  activity_states: Array<{
    id: number;
    name: string;
    room: string;
    priority: string;
    start_time: string;
    end_time: string;
    impact: number;
    state: string;
    recovering: boolean;
    required_resource_ids: number[];
  }>;
  resilience: {
    before: ResilienceScore;
    after: ResilienceScore;
    without_backups: ResilienceScore;
  };
  resilience_before: number;
  resilience_after: number;
  backup_coverage: Record<string, number>;
  duration_analysis: Array<{
    resource_id: number;
    resource_name: string;
    category: string;
    duration_minutes: number;
    nominal_backup_minutes: number;
    backup_effectiveness_multiplier: number;
    severity_multiplier: number;
    exhaustion_risk: string;
    note: string;
  }>;
  schedule: SchedulePayload;
  recovery_plan: RecoveryAction[];
  cascade: Array<{
    from: string;
    from_key?: string;
    to: string;
    to_key?: string;
    to_kind: string;
    to_id: number;
    strength: number;
    dependency_type: string;
    note: string;
  }>;
  critical_paths: Array<{
    nodes: string[];
    names: string[];
    strength: number;
    length: number;
    target_priority: string;
  }>;
  assumptions: string[];
}

export interface Simulation {
  id: number;
  event_id: number;
  scenario_name: string;
  target_resource_ids: number[];
  failed_resource_ids: number[];
  severity: number;
  duration_minutes: number;
  activated_backup_ids: number[];
  impact_score: number;
  resilience_before: number;
  resilience_after: number;
  results: SimulationResult;
  created_at: string;
}

export interface SimulationSummary {
  id: number;
  event_id: number;
  scenario_name: string;
  severity: number;
  duration_minutes: number;
  impact_score: number;
  resilience_before: number;
  resilience_after: number;
  activated_backup_ids: number[];
  created_at: string;
}

export interface ResilienceScore {
  overall: number;
  label: string;
  components: Record<
    string,
    {
      score: number;
      weight: number;
      label: string;
      explanation: string;
    }
  >;
  weights: Record<string, number>;
  backup_coverage: Record<string, number>;
  method: string;
}

export interface ScheduleEntry {
  activity_id: number;
  name: string;
  priority: string;
  room: string;
  start_time: string;
  end_time: string;
  expected_attendance: number;
  state?: string;
  impact?: number;
  change_type?: string;
}

export interface ScheduleConflict {
  type: string;
  severity: string;
  activity_ids: number[];
  resource_id?: number;
  message: string;
}

export interface SchedulePayload {
  original: ScheduleEntry[];
  disrupted: ScheduleEntry[];
  revised: ScheduleEntry[];
  changes: Array<{
    activity_id: number;
    name: string;
    priority: string;
    change_type: 'relocate' | 'reschedule' | 'unchanged' | 'unresolved';
    original: { room: string; start_time: string; end_time: string };
    revised: { room: string; start_time: string; end_time: string };
    delay_minutes: number;
    reason: string;
  }>;
  counts: { relocate: number; reschedule: number; unchanged: number; unresolved: number };
  original_conflicts: ScheduleConflict[];
  revised_conflicts: ScheduleConflict[];
  room_status: Array<{ name: string; capacity: number; blocked: boolean; resource_id: number | null }>;
  window: { start_time: string; end_time: string };
  method: string;
}

export interface RecoveryAction {
  id: string;
  category: string;
  problem: string;
  action: string;
  resources_required: string[];
  resource_available?: boolean;
  expected_impact: string;
  priority: Priority;
  reason: string;
  constraints?: string[];
  estimated_recovery_minutes?: number;
  status: 'recommended' | 'active' | 'unresolved';
  backup_id?: number;
}

export interface RecoveryPlan {
  id: number;
  event_id: number;
  simulation_id: number | null;
  name: string;
  status: string;
  activated_backup_ids: number[];
  actions: RecoveryAction[];
  validation_summary: { valid: boolean; valid_backup_ids: number[]; rejected: unknown[]; warnings: string[] };
  resilience_before: number;
  resilience_after: number;
  notes: string;
  created_at: string;
  applied_at: string | null;
}

export interface GapsPayload {
  expected_participants: number;
  items: Array<{
    resource_id: number;
    name: string;
    category: string;
    category_label: string;
    unit: string;
    priority: string;
    status: string;
    location: string;
    available: number;
    allocated: number;
    required: number;
    gap: number;
    shortage: number;
    surplus: number;
    utilisation_percent: number;
    allocation_utilisation_percent: number;
    severity: string;
    suggested_additional: number;
    suggested_action: string;
    basis: string;
  }>;
  categories: Array<{
    category: string;
    label: string;
    required: number;
    available: number;
    allocated: number;
    shortage: number;
    unit: string;
    item_count: number;
    mixed_units: boolean;
    utilisation_percent: number;
    allocation_utilisation_percent: number;
    status: string;
  }>;
  unit_totals: Array<{
    unit: string;
    required: number;
    available: number;
    allocated: number;
    shortage: number;
    item_count: number;
    coverage_percent: number;
  }>;
  backups: Array<{
    resource_id: number;
    name: string;
    backup_for: string;
    available: number;
    unit: string;
    status: string;
  }>;
  shortage_items: GapsPayload['items'];
  totals: {
    primary_items: number;
    categories_total: number;
    categories_with_shortage: number;
    sufficiency_percent: number;
    items_with_shortage: number;
    backup_count: number;
  };
  method: string;
}

export interface DependencyAnalysis {
  graph: {
    nodes: Array<{
      node_id: string;
      kind: 'resource' | 'activity';
      node_id_num?: number;
      node_id_ref?: number;
      name: string;
      category: string;
      priority: string;
      status: string;
      is_backup: boolean;
      location: string;
      node_db_id?: number;
    }>;
    edges: Array<{
      source: string;
      target: string;
      id: number;
      strength: number;
      dependency_type: string;
      note: string;
    }>;
  };
  counts: { resources: number; activities: number; edges: number; cycles: number };
  has_cycles: boolean;
  cycles: Array<{ nodes: string[]; names: string[] }>;
  critical_paths: Array<{ nodes: string[]; names: string[]; strength: number; length: number; target_priority: string }>;
  critical_resources: Array<{
    resource_id: number;
    node_id: string;
    name: string;
    category: string;
    priority: string;
    affected_activity_count: number;
    affected_resource_count: number;
    exposure_percent: number;
    score: number;
  }>;
  single_points_of_failure: Array<{
    resource_id: number;
    node_id: string;
    name: string;
    category: string;
    priority: string;
    exposure_percent: number;
    sole_provider_for: string[];
    reason: string;
  }>;
  critical_dependencies: Array<{
    id: number;
    source: string;
    target: string;
    source_name: string;
    target_name: string;
    strength: number;
    dependency_type: string;
    criticality: number;
    note: string;
  }>;
  orphan_activities: string[];
  unlinked_resources: string[];
  method: string;
}

export interface StressTestResult {
  event_id: number;
  total_scenarios_run: number;
  configuration: {
    include_pairwise: boolean;
    include_backup_failure: boolean;
    max_pairs: number;
    severity: number;
    duration_minutes: number;
  };
  summary: {
    impact_stats: { mean: number; max: number; min: number; p90: number };
    single_failure_count: number;
    pairwise_count: number;
    with_backup_count: number;
    hard_recovery_count: number;
    most_vulnerable_resource: string | null;
    worst_case_scenario: string | null;
    worst_case_impact: number;
  };
  vulnerability_ranking: Array<{
    resource_id: number;
    name: string;
    category: string;
    priority: string;
    solo_impact_score: number;
    resilience_drop: number;
    affected_activities: number;
    affected_resources: number;
    has_backup: boolean;
    recovery_difficulty: string;
    mean_exposure_across_tests: number;
  }>;
  worst_case_scenarios: Array<{
    scenario_name: string;
    mode: string;
    target_resource_ids: number[];
    target_names: string[];
    impact_score: number;
    resilience_after: number;
    affected_activities: number;
    affected_rooms: number;
    recovery_difficulty: string;
    overall_state: string;
  }>;
  failure_frequency: Array<{
    activity_id: number;
    name: string;
    failure_count: number;
    failure_rate_percent: number;
  }>;
  vulnerability_matrix: Array<{
    resource_id: number;
    resource_name: string;
    category: string;
    impact_score: number;
    activity_impacts: Record<string, number>;
  }>;
  all_scenarios: StressTestResult['worst_case_scenarios'];
  method: string;
}

export interface AnalyticsPayload {
  event_id: number;
  generated_at: string;
  resilience: ResilienceScore;
  gaps: GapsPayload;
  dependency: DependencyAnalysis;
  simulations: Array<{
    id: number;
    scenario_name: string;
    created_at: string;
    impact_score: number;
    resilience_before: number;
    resilience_after: number;
    severity: number;
    duration_minutes: number;
    activated_backup_ids: number[];
    affected_activities: number;
    affected_resources: number;
    overall_state: string;
  }>;
  activities: Array<{
    id: number;
    name: string;
    room: string;
    start_time: string;
    end_time: string;
    priority: string;
    expected_attendance: number;
    required_resources: string[];
  }>;
  recovery_performance: {
    total_runs: number;
    recovered_runs: number;
    unmitigated_runs: number;
    avg_resilience_with_backups: number;
    avg_resilience_without_backups: number;
    avg_recovery_gain: number;
    top_tested_targets: Array<{ name: string; count: number }>;
  };
  quick_stats: {
    resources: number;
    activities: number;
    dependencies: number;
    simulations: number;
    participants: number;
    floors: number;
    venue_rooms: number;
    venue_objects: number;
    shortage_items: number;
    single_points_of_failure: number;
    average_impact: number;
  };
}

export interface AIStatus {
  ai_available: boolean;
  api_key_configured: boolean;
  sdk_installed: boolean;
  model: string;
  mode: 'gemini' | 'deterministic';
  env_var: string;
  message: string;
}
