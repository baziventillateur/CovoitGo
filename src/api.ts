import { supabase } from './supabase';

export type Mode = 'driver' | 'passenger';
export type Notify = (text: string, kind?: 'ok' | 'err') => void;

export type Match = {
  id: string;
  trip_id: string;
  request_id: string;
  role: Mode;
  status: 'proposed' | 'accepted' | 'declined' | 'cancelled' | 'completed';
  stage: 'scheduled' | 'driver_en_route' | 'driver_arrived' | 'on_board';
  proposed_by_me: boolean;
  other_id: string;
  other_name: string;
  other_rating: number | null;
  other_reviews: number;
  reviewed_by_me: boolean;
  other_phone: string | null;
  pickup_label: string;
  dropoff_label: string;
  trip_origin_label: string;
  trip_dest_label: string;
  meet_at: string;
  cost_share_cents: number;
  seats: number;
  note: string | null;
  vehicle_model: string | null;
  vehicle_color: string | null;
  vehicle_plate: string | null;
  updated_at: string;
  ride_minutes: number | null;
  driver_distance_m?: number | null;
  pay_method?: 'cash' | 'card';
  fee_cents?: number;
  price_cents?: number | null;
  paid_at?: string | null;
  driver_seen_at?: string | null;
  traffic_delay_min?: number | null;
};

export type Listing = {
  id: string;
  origin_label: string;
  dest_label: string;
  window_start: string;
  window_end: string;
  seats?: number;
  seats_taken?: number;
  note?: string | null;
  status?: string;
  cost_share_cents?: number;
  duration_min?: number | null;
  traffic_delay_min?: number | null;
  traffic_checked_at?: string | null;
  series_id?: string | null;
  round_id?: string | null;
  is_return?: boolean;
};

// Messagerie d'un trajet confirmé.
export type ChatMessage = { id: number; match_id: string; sender_id: string; body: string; created_at: string };

// Un trajet réalisé (historique) : conducteur, un trajet avec ses passagers ; passager, chaque trajet.
export type HistoryItem = {
  listing_id: string;
  origin_label: string;
  dest_label: string;
  depart_at: string;
  done_at: string;
  people: { id: string; name: string }[];
  cents: number | null;
};

export type EditTrip = {
  id: string;
  from: { label: string; lng: number; lat: number };
  to: { label: string; lng: number; lat: number };
  start: string;
  flex: number;
  seats: number;
  price: number;
};

export type MoneyRow = { match_id: string; role: Mode; at: string; cents: number; from_label: string; to_label: string };

export type Candidate = {
  trip_id: string;
  request_id: string;
  user_id: string;
  name: string;
  rating: number | null;
  reviews: number;
  origin_label: string;
  dest_label: string;
  overlap_start: string;
  pickup_m: number;
  dropoff_m?: number;
  shared_km: number;
  seats_left?: number;
  cost_share_cents?: number;
  ride_minutes?: number;
  detour_min?: number | null;
  traffic_delay_min?: number | null;
  seats?: number;
  note?: string | null;
};

export type Review = {
  id: number;
  rating: number;
  comment: string | null;
  created_at: string;
  author_id: string;
  author: { display_name: string } | null;
};

export type PublicProfile = { display_name: string; points: number; created_at: string; badges: string[] };

export type Notification = {
  id: number;
  match_id: string | null;
  role: Mode;
  kind: string;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
};

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const api = {
  async matches(): Promise<Match[]> {
    const list = (await rpc<Match[]>('my_matches')) ?? [];
    // Durée estimée des trajets confirmés : lue sur la mise en relation elle-même.
    const live = list.filter((m) => m.status === 'accepted' || m.status === 'proposed').map((m) => m.id);
    if (live.length) {
      const { data } = await supabase.from('matches').select('id,ride_minutes,driver_distance_m,driver_seen_at,pay_method,fee_cents,price_cents,paid_at').in('id', live);
      const rows = new Map((data ?? []).map((r: any) => [r.id, r]));
      for (const m of list) {
        m.ride_minutes = rows.get(m.id)?.ride_minutes ?? null;
        m.driver_distance_m = rows.get(m.id)?.driver_distance_m ?? null;
        m.driver_seen_at = rows.get(m.id)?.driver_seen_at ?? null;
        m.pay_method = rows.get(m.id)?.pay_method ?? 'cash';
        m.fee_cents = rows.get(m.id)?.fee_cents ?? 0;
        m.price_cents = rows.get(m.id)?.price_cents ?? null;
        m.paid_at = rows.get(m.id)?.paid_at ?? null;
      }
      // Retard dû à la circulation, ramené à la portion du passager.
      const tripIds = [...new Set(list.filter((m) => m.status === 'accepted').map((m) => m.trip_id))];
      const { data: trips } = await supabase.from('trips').select('id,duration_min,traffic_delay_min').in('id', tripIds);
      const byTrip = new Map((trips ?? []).map((t: any) => [t.id, t]));
      for (const m of list) {
        const t = byTrip.get(m.trip_id);
        m.traffic_delay_min =
          t?.traffic_delay_min != null && t.duration_min > 0 && m.ride_minutes
            ? Math.round(t.traffic_delay_min * Math.min(1, m.ride_minutes / t.duration_min))
            : null;
      }
    }
    return list;
  },
  propose: (tripId: string, requestId: string) =>
    rpc<string>('propose_match', { p_trip_id: tripId, p_request_id: requestId }),
  respond: (id: string, accept: boolean) => rpc<string>('respond_match', { p_match_id: id, p_accept: accept }),
  advance: (id: string) => rpc<string>('advance_match', { p_match_id: id }),
  // Position du chauffeur en route : seule la distance au rendez-vous est gardée côté serveur.
  driverPing: (matchId: string, lng: number, lat: number) =>
    rpc<number | null>('driver_ping', { p_match_id: matchId, p_lng: lng, p_lat: lat }),
  // Détours déjà calculés pour mes trajets : « trajet + demande » → minutes.
  async detours(tripIds: string[]): Promise<Record<string, number>> {
    if (!tripIds.length) return {};
    const { data } = await supabase.from('trip_detours').select('trip_id,request_id,detour_min').in('trip_id', tripIds);
    return Object.fromEntries((data ?? []).map((d: any) => [d.trip_id + d.request_id, d.detour_min]));
  },
  async computeDetours(tripId: string, requestIds: string[]): Promise<void> {
    try {
      await supabase.functions.invoke('trafic', { body: { detours: { trip_id: tripId, request_ids: requestIds } } });
    } catch {
      /* le détour reste simplement non affiché */
    }
  },
  // Trois heures de départ comparées selon la circulation habituelle (à la demande du conducteur).
  async trafficSlots(
    from: { lat: number; lng: number },
    to: { lat: number; lng: number },
    start: string,
    flexMin: number,
  ): Promise<{ at: string; minutes: number; delay_min: number }[] | null> {
    try {
      const { data } = await supabase.functions.invoke('trafic', {
        body: { slots: { from: { lat: from.lat, lng: from.lng }, to: { lat: to.lat, lng: to.lng }, start, flex_min: flexMin } },
      });
      return data?.ok ? data.slots : null;
    } catch {
      return null;
    }
  },
  // Durée avec la circulation, calculée côté serveur. Sans effet si le service n'est pas configuré.
  async traffic(tripId: string, live: boolean): Promise<void> {
    try {
      await supabase.functions.invoke('trafic', { body: { trip_id: tripId, live } });
    } catch {
      /* la durée de l'itinéraire reste affichée */
    }
  },
  cancelMatch: (id: string) => rpc<void>('cancel_match', { p_match_id: id }),
  // Paiement par carte : lien vers la page Stripe, puis vérification au retour.
  async pay(matchId: string): Promise<string> {
    const { data, error } = await supabase.functions.invoke('paiement', { body: { action: 'pay', match_id: matchId } });
    if (error || !data?.ok) throw new Error(data?.message ?? 'Paiement par carte indisponible pour le moment');
    if (data.paid) return '';
    return data.url as string;
  },
  async confirmPayment(matchId: string): Promise<boolean> {
    try {
      const { data } = await supabase.functions.invoke('paiement', { body: { action: 'confirm', match_id: matchId } });
      return !!data?.paid;
    } catch {
      return false;
    }
  },
  // Frais d'espèces dus par le chauffeur ; au-delà du seuil, plus de trajets en espèces.
  async cashDebt(): Promise<{ debt: number; max_debt: number; blocked: boolean }> {
    const rows = await rpc<{ debt: number; max_debt: number; blocked: boolean }[]>('cash_debt_status');
    return rows?.[0] ?? { debt: 0, max_debt: 500, blocked: false };
  },
  setPayMethod: (requestId: string, method: 'cash' | 'card') =>
    rpc<void>('set_request_pay_method', { p_request_id: requestId, p_method: method }),
  // Détour maximum accepté par le conducteur (minutes) : 15 par défaut, entre 5 et 30.
  async maxDetour(): Promise<number> {
    const { data } = await supabase.from('driver_settings').select('max_detour_min').maybeSingle();
    return data?.max_detour_min ?? 15;
  },
  setMaxDetour: (minutes: number) => rpc<number>('set_max_detour', { p_minutes: minutes }),
  // Rattache les dates d'un trajet ou d'une recherche récurrente à une même série.
  setSeries: (ids: string[], series: string) => rpc<void>('set_series', { p_ids: ids, p_series: series }),
  // Messagerie (trajet confirmé seulement ; fermée après la course).
  async chatMessages(matchId: string, afterId = 0): Promise<ChatMessage[]> {
    const { data, error } = await supabase
      .from('messages')
      .select('id,match_id,sender_id,body,created_at')
      .eq('match_id', matchId)
      .gt('id', afterId)
      .order('id', { ascending: true })
      .limit(300);
    if (error) throw new Error(error.message);
    return (data ?? []) as ChatMessage[];
  },
  async chatReadOf(matchId: string, userId: string): Promise<string | null> {
    const { data } = await supabase.from('chat_reads').select('read_at').eq('match_id', matchId).neq('user_id', userId).maybeSingle();
    return data?.read_at ?? null;
  },
  sendMessage: (matchId: string, body: string) => rpc<number>('send_message', { p_match_id: matchId, p_body: body }),
  chatMarkRead: (matchId: string) => rpc<void>('chat_mark_read', { p_match_id: matchId }),
  async unreadMessages(): Promise<Record<string, number>> {
    const rows = (await rpc<{ match_id: string; unread: number }[]>('my_unread_messages')) ?? [];
    return Object.fromEntries(rows.map((r) => [r.match_id, r.unread]));
  },
  setRound: (ids: string[], round: string, returnIds: string[]) =>
    rpc<void>('set_round', { p_ids: ids, p_round: round, p_return_ids: returnIds }),
  // Toute une proposition d'un coup (dates passées et dates avec passager confirmé épargnées).
  listingsAction: (ids: string[], action: 'pause' | 'resume' | 'cancel' | 'cancel_requests') =>
    rpc<{ done: number; kept: number }>('listings_action', { p_ids: ids, p_action: action }),
  history: (mode: Mode, limit = 200) => rpc<HistoryItem[]>('my_history', { p_role: mode, p_limit: limit }).then((r) => r ?? []),
  // Action sur toutes les dates à venir d'une série ; les dates avec un passager confirmé sont gardées.
  seriesAction: (series: string, action: 'pause' | 'resume' | 'cancel' | 'cancel_requests') =>
    rpc<{ done: number; kept: number }>('series_action', { p_series: series, p_action: action }),
  money: async () => (await rpc<MoneyRow[]>('my_money')) ?? [],
  cancelTrip: (id: string) => rpc<void>('cancel_trip', { p_trip_id: id }),
  pauseTrip: (id: string) => rpc<void>('pause_trip', { p_trip_id: id }),
  resumeTrip: (id: string) => rpc<void>('resume_trip', { p_trip_id: id }),
  async tripForEdit(id: string): Promise<EditTrip> {
    const rows = await rpc<any[]>('trip_for_edit', { p_trip_id: id });
    const t = rows?.[0];
    if (!t) throw new Error('Trajet introuvable');
    return {
      id,
      from: { label: t.origin_label, lng: t.origin_lng, lat: t.origin_lat },
      to: { label: t.dest_label, lng: t.dest_lng, lat: t.dest_lat },
      start: t.window_start,
      flex: Math.round((new Date(t.window_end).getTime() - new Date(t.window_start).getTime()) / 60_000),
      seats: t.seats,
      price: t.cost_share_cents,
    };
  },
  cancelRequest: (id: string) => rpc<void>('cancel_request', { p_request_id: id }),
  setPhone: (phone: string) => rpc<void>('set_phone', { p_phone: phone }),
  setVehicle: (model: string, color: string, plate: string) =>
    rpc<void>('set_vehicle', { p_model: model, p_color: color, p_plate: plate }),
  markRead: () => rpc<void>('mark_notifications_read'),
  setEmailEnabled: (on: boolean) => rpc<void>('set_email_enabled', { p_enabled: on }),
  // Premiers pas : étape atteinte et mode choisi, gardés côté serveur (reprise après installation).
  onboardingSave: (step: string | null, mode: Mode | null = null, done = false) =>
    rpc<void>('onboarding_save', { p_step: step, p_mode: mode, p_done: done }),
  onboardingRestart: () => rpc<void>('onboarding_restart'),
  claim: (matchId: string, category: string, message: string) =>
    rpc<void>('submit_claim', { p_match_id: matchId, p_category: category, p_message: message }),
  review: (matchId: string, rating: number, comment: string) =>
    rpc<void>('submit_review', { p_match_id: matchId, p_rating: rating, p_comment: comment }),

  // Fiche publique d'une personne : jamais de téléphone ni de véhicule ici.
  async publicProfile(userId: string): Promise<PublicProfile | null> {
    const [p, b] = await Promise.all([
      supabase.from('profiles').select('display_name,points,created_at').eq('id', userId).maybeSingle(),
      supabase.from('user_badges').select('badges(label)').eq('user_id', userId),
    ]);
    if (!p.data) return null;
    return { ...p.data, badges: (b.data ?? []).map((r: any) => r.badges?.label).filter(Boolean) };
  },

  async reviews(userId: string): Promise<Review[]> {
    const { data, error } = await supabase
      .from('reviews')
      .select('id,rating,comment,created_at,author_id,author:profiles!reviews_author_id_fkey(display_name)')
      .eq('target_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as Review[];
  },

  async notifications(): Promise<Notification[]> {
    const { data, error } = await supabase
      .from('notifications')
      .select('id,match_id,role,kind,title,body,read_at,created_at')
      .order('created_at', { ascending: false })
      .limit(60);
    if (error) throw new Error(error.message);
    return (data ?? []) as Notification[];
  },

  // Mes annonces en cours (trajets en mode conducteur, recherches en mode passager).
  // Une recherche déjà acceptée reste listée : c'est le « dossier » qui porte le trajet confirmé.
  async listings(mode: Mode, uid: string): Promise<Listing[]> {
    const q =
      mode === 'driver'
        ? supabase
            .from('trips')
            .select('id,origin_label,dest_label,window_start,window_end,seats,seats_taken,status,cost_share_cents,duration_min,traffic_delay_min,traffic_checked_at,series_id,round_id,is_return')
            .eq('driver_id', uid)
            .in('status', ['open', 'full', 'paused'])
        : supabase
            .from('requests')
            .select('id,origin_label,dest_label,window_start,window_end,seats,note,series_id,round_id,is_return')
            .eq('passenger_id', uid)
            .in('status', ['open', 'matched']);
    // Les plus proches d'abord (les trajets récurrents peuvent être nombreux).
    const since = new Date(Date.now() - 86400_000).toISOString();
    const { data, error } = await q.gte('window_end', since).order('window_start', { ascending: true }).limit(200);
    if (error) throw new Error(error.message);
    return (data ?? []) as Listing[];
  },

  async candidates(mode: Mode, listingId: string): Promise<Candidate[]> {
    if (mode === 'driver') {
      const rows = await rpc<any[]>('find_requests_for_trip', { p_trip_id: listingId, p_radius_m: 12000 });
      return (rows ?? []).map((r) => ({ ...r, trip_id: listingId, name: r.passenger_name }));
    }
    const rows = await rpc<any[]>('find_trips_for_request', { p_request_id: listingId, p_radius_m: 12000 });
    return (rows ?? []).map((r) => ({ ...r, request_id: listingId, name: r.driver_name }));
  },
};
