-- reyted — current data model. GENERATED, do not edit.
-- Source: db/migrations/*.sql · Regenerate: pnpm db:dump-schema

--
-- PostgreSQL database dump
--

\restrict HbiZfnDIfEhO1Dg9sZpnjZih8ZbFDViL2Zwha2puM5LkwVLLaVdPccn4aXJ6GXO

-- Dumped from database version 16.15
-- Dumped by pg_dump version 16.15

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: citext; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS citext WITH SCHEMA public;


--
-- Name: EXTENSION citext; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION citext IS 'data type for case-insensitive character strings';


--
-- Name: pg_trgm; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;


--
-- Name: EXTENSION pg_trgm; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pg_trgm IS 'text similarity measurement and index searching based on trigrams';


--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;


--
-- Name: EXTENSION pgcrypto; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pgcrypto IS 'cryptographic functions';


--
-- Name: collaborator_role; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.collaborator_role AS ENUM (
    'owner',
    'editor'
);


--
-- Name: collection_visibility; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.collection_visibility AS ENUM (
    'public',
    'unlisted',
    'private'
);


--
-- Name: credit_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.credit_type AS ENUM (
    'director',
    'cast'
);


--
-- Name: notification_kind; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.notification_kind AS ENUM (
    'follow',
    'record_like',
    'record_comment',
    'collection_comment',
    'collection_invite',
    'collection_updated'
);


--
-- Name: profile_visibility; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.profile_visibility AS ENUM (
    'public',
    'private'
);


--
-- Name: report_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.report_status AS ENUM (
    'open',
    'reviewing',
    'resolved',
    'dismissed'
);


--
-- Name: report_subject; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.report_subject AS ENUM (
    'record',
    'comment',
    'collection',
    'user'
);


--
-- Name: enforce_collaborator_cap(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_collaborator_cap() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  IF (SELECT count(*) FROM collection_collaborators
      WHERE collection_id = NEW.collection_id) > 5 THEN
    RAISE EXCEPTION 'COLLECTION_COLLABORATOR_LIMIT: max 5 members per collection';
  END IF;
  RETURN NULL;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: api_keys; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.api_keys (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    name text NOT NULL,
    key_prefix text NOT NULL,
    key_hash text NOT NULL,
    scopes text[] DEFAULT '{}'::text[] NOT NULL,
    last_used_at timestamp with time zone,
    expires_at timestamp with time zone,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: auth_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auth_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    purpose text NOT NULL,
    token_hash text NOT NULL,
    payload jsonb,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT auth_tokens_purpose_check CHECK ((purpose = ANY (ARRAY['email_verify'::text, 'password_reset'::text, 'email_change'::text])))
);


--
-- Name: blocks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.blocks (
    blocker_id uuid NOT NULL,
    blocked_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT no_self_block CHECK ((blocker_id <> blocked_id))
);


--
-- Name: collection_collaborators; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.collection_collaborators (
    collection_id uuid NOT NULL,
    user_id uuid NOT NULL,
    role public.collaborator_role DEFAULT 'editor'::public.collaborator_role NOT NULL,
    added_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: collection_follows; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.collection_follows (
    collection_id uuid NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: collection_items; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.collection_items (
    collection_id uuid NOT NULL,
    film_id uuid NOT NULL,
    "position" integer NOT NULL,
    note text,
    added_by uuid,
    added_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT note_length CHECK (((note IS NULL) OR (length(note) <= 500)))
);


--
-- Name: collections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.collections (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_id uuid NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    description text,
    visibility public.collection_visibility DEFAULT 'public'::public.collection_visibility NOT NULL,
    is_ranked boolean DEFAULT false NOT NULL,
    film_count integer DEFAULT 0 NOT NULL,
    follower_count integer DEFAULT 0 NOT NULL,
    comment_count integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT desc_length CHECK (((description IS NULL) OR (length(description) <= 2000))),
    CONSTRAINT name_length CHECK (((length(name) >= 1) AND (length(name) <= 100)))
);


--
-- Name: comments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.comments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    author_id uuid NOT NULL,
    record_id uuid,
    collection_id uuid,
    body text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT body_length CHECK (((length(body) >= 1) AND (length(body) <= 2000))),
    CONSTRAINT exactly_one_parent CHECK (((((record_id IS NOT NULL))::integer + ((collection_id IS NOT NULL))::integer) = 1))
);


--
-- Name: film_credits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.film_credits (
    film_id uuid NOT NULL,
    person_id uuid NOT NULL,
    credit_type public.credit_type NOT NULL,
    character_name text,
    sort_order smallint DEFAULT 0 NOT NULL
);


--
-- Name: film_genres; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.film_genres (
    film_id uuid NOT NULL,
    genre_id smallint NOT NULL
);


--
-- Name: film_similar; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.film_similar (
    film_id uuid NOT NULL,
    similar_film_id uuid NOT NULL,
    sort_order smallint DEFAULT 0 NOT NULL,
    CONSTRAINT no_self_similar CHECK ((film_id <> similar_film_id))
);


--
-- Name: films; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.films (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tmdb_id integer NOT NULL,
    imdb_id text,
    title text NOT NULL,
    original_title text,
    slug text NOT NULL,
    release_date date,
    release_year smallint GENERATED ALWAYS AS ((EXTRACT(year FROM release_date))::smallint) STORED,
    runtime_minutes smallint,
    overview text,
    tagline text,
    poster_path text,
    backdrop_path text,
    original_language text,
    adult boolean DEFAULT false NOT NULL,
    tmdb_popularity real DEFAULT 0 NOT NULL,
    reything_count integer DEFAULT 0 NOT NULL,
    reything_sum integer DEFAULT 0 NOT NULL,
    reything_avg numeric(3,2),
    reything_hist smallint[] DEFAULT '{0,0,0,0,0,0,0,0,0,0}'::smallint[] NOT NULL,
    watcher_count integer DEFAULT 0 NOT NULL,
    record_count integer DEFAULT 0 NOT NULL,
    spotlight_count integer DEFAULT 0 NOT NULL,
    collection_count integer DEFAULT 0 NOT NULL,
    watchlist_count integer DEFAULT 0 NOT NULL,
    popularity_score real DEFAULT 0 NOT NULL,
    synced_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: follows; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.follows (
    follower_id uuid NOT NULL,
    followee_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT no_self_follow CHECK ((follower_id <> followee_id))
);


--
-- Name: genres; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.genres (
    id smallint NOT NULL,
    name text NOT NULL
);


--
-- Name: notifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notifications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    actor_id uuid,
    kind public.notification_kind NOT NULL,
    subject jsonb DEFAULT '{}'::jsonb NOT NULL,
    read_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: people; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.people (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    tmdb_id integer NOT NULL,
    name text NOT NULL,
    profile_path text
);


--
-- Name: record_likes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.record_likes (
    record_id uuid NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: records; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.records (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    film_id uuid NOT NULL,
    watched_on date DEFAULT CURRENT_DATE NOT NULL,
    rating_half smallint,
    review_text text,
    contains_spoilers boolean DEFAULT false NOT NULL,
    is_rewatch boolean DEFAULT false NOT NULL,
    like_count integer DEFAULT 0 NOT NULL,
    comment_count integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT not_future CHECK ((watched_on <= (CURRENT_DATE + 1))),
    CONSTRAINT rating_range CHECK (((rating_half IS NULL) OR ((rating_half >= 1) AND (rating_half <= 10)))),
    CONSTRAINT review_length CHECK (((review_text IS NULL) OR (length(review_text) <= 10000)))
);


--
-- Name: reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    reporter_id uuid NOT NULL,
    subject_type public.report_subject NOT NULL,
    subject_id uuid NOT NULL,
    reason text NOT NULL,
    detail text,
    status public.report_status DEFAULT 'open'::public.report_status NOT NULL,
    resolved_by uuid,
    resolved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    family_id uuid NOT NULL,
    refresh_token_hash text NOT NULL,
    user_agent text,
    ip_address inet,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: spotlight_films; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.spotlight_films (
    user_id uuid NOT NULL,
    film_id uuid NOT NULL,
    "position" smallint NOT NULL,
    CONSTRAINT position_range CHECK ((("position" >= 1) AND ("position" <= 5)))
);


--
-- Name: user_films; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_films (
    user_id uuid NOT NULL,
    film_id uuid NOT NULL,
    is_watched boolean DEFAULT false NOT NULL,
    first_watched_at date,
    rating_half smallint,
    rated_at timestamp with time zone,
    in_watchlist boolean DEFAULT false NOT NULL,
    watchlist_added_at timestamp with time zone,
    record_count integer DEFAULT 0 NOT NULL,
    last_recorded_on date,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT rating_range CHECK (((rating_half IS NULL) OR ((rating_half >= 1) AND (rating_half <= 10)))),
    CONSTRAINT records_imply_watched CHECK (((record_count = 0) OR is_watched)),
    CONSTRAINT watchlist_excludes_watched CHECK ((NOT (is_watched AND in_watchlist)))
);


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    username public.citext NOT NULL,
    email public.citext NOT NULL,
    password_hash text NOT NULL,
    display_name text,
    bio text,
    pronouns text,
    avatar_url text,
    banner_url text,
    visibility public.profile_visibility DEFAULT 'public'::public.profile_visibility NOT NULL,
    watchlist_is_public boolean DEFAULT true NOT NULL,
    email_verified_at timestamp with time zone,
    onboarding_completed_at timestamp with time zone,
    username_changed_at timestamp with time zone,
    follower_count integer DEFAULT 0 NOT NULL,
    following_count integer DEFAULT 0 NOT NULL,
    watched_count integer DEFAULT 0 NOT NULL,
    collection_count integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT bio_length CHECK (((bio IS NULL) OR (length(bio) <= 500))),
    CONSTRAINT pronouns_length CHECK (((pronouns IS NULL) OR (length(pronouns) <= 40))),
    CONSTRAINT username_format CHECK ((username OPERATOR(public.~) '^[a-z0-9_]{3,20}$'::public.citext))
);


--
-- Name: api_keys api_keys_key_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_keys
    ADD CONSTRAINT api_keys_key_hash_key UNIQUE (key_hash);


--
-- Name: api_keys api_keys_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_keys
    ADD CONSTRAINT api_keys_pkey PRIMARY KEY (id);


--
-- Name: auth_tokens auth_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_tokens
    ADD CONSTRAINT auth_tokens_pkey PRIMARY KEY (id);


--
-- Name: auth_tokens auth_tokens_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_tokens
    ADD CONSTRAINT auth_tokens_token_hash_key UNIQUE (token_hash);


--
-- Name: blocks blocks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blocks
    ADD CONSTRAINT blocks_pkey PRIMARY KEY (blocker_id, blocked_id);


--
-- Name: collection_collaborators collection_collaborators_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collection_collaborators
    ADD CONSTRAINT collection_collaborators_pkey PRIMARY KEY (collection_id, user_id);


--
-- Name: collection_follows collection_follows_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collection_follows
    ADD CONSTRAINT collection_follows_pkey PRIMARY KEY (collection_id, user_id);


--
-- Name: collection_items collection_items_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collection_items
    ADD CONSTRAINT collection_items_pkey PRIMARY KEY (collection_id, film_id);


--
-- Name: collections collections_owner_id_slug_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collections
    ADD CONSTRAINT collections_owner_id_slug_key UNIQUE (owner_id, slug);


--
-- Name: collections collections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collections
    ADD CONSTRAINT collections_pkey PRIMARY KEY (id);


--
-- Name: comments comments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comments
    ADD CONSTRAINT comments_pkey PRIMARY KEY (id);


--
-- Name: film_credits film_credits_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.film_credits
    ADD CONSTRAINT film_credits_pkey PRIMARY KEY (film_id, person_id, credit_type);


--
-- Name: film_genres film_genres_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.film_genres
    ADD CONSTRAINT film_genres_pkey PRIMARY KEY (film_id, genre_id);


--
-- Name: film_similar film_similar_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.film_similar
    ADD CONSTRAINT film_similar_pkey PRIMARY KEY (film_id, similar_film_id);


--
-- Name: films films_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.films
    ADD CONSTRAINT films_pkey PRIMARY KEY (id);


--
-- Name: films films_tmdb_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.films
    ADD CONSTRAINT films_tmdb_id_key UNIQUE (tmdb_id);


--
-- Name: follows follows_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.follows
    ADD CONSTRAINT follows_pkey PRIMARY KEY (follower_id, followee_id);


--
-- Name: genres genres_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.genres
    ADD CONSTRAINT genres_pkey PRIMARY KEY (id);


--
-- Name: notifications notifications_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_pkey PRIMARY KEY (id);


--
-- Name: people people_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.people
    ADD CONSTRAINT people_pkey PRIMARY KEY (id);


--
-- Name: people people_tmdb_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.people
    ADD CONSTRAINT people_tmdb_id_key UNIQUE (tmdb_id);


--
-- Name: record_likes record_likes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.record_likes
    ADD CONSTRAINT record_likes_pkey PRIMARY KEY (record_id, user_id);


--
-- Name: records records_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.records
    ADD CONSTRAINT records_pkey PRIMARY KEY (id);


--
-- Name: reports reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reports
    ADD CONSTRAINT reports_pkey PRIMARY KEY (id);


--
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);


--
-- Name: sessions sessions_refresh_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_refresh_token_hash_key UNIQUE (refresh_token_hash);


--
-- Name: spotlight_films spotlight_films_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spotlight_films
    ADD CONSTRAINT spotlight_films_pkey PRIMARY KEY (user_id, film_id);


--
-- Name: spotlight_films spotlight_position_unique; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spotlight_films
    ADD CONSTRAINT spotlight_position_unique UNIQUE (user_id, "position") DEFERRABLE;


--
-- Name: user_films user_films_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_films
    ADD CONSTRAINT user_films_pkey PRIMARY KEY (user_id, film_id);


--
-- Name: users users_email_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: users users_username_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_username_key UNIQUE (username);


--
-- Name: api_keys_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX api_keys_user ON public.api_keys USING btree (user_id) WHERE (revoked_at IS NULL);


--
-- Name: auth_tokens_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX auth_tokens_user ON public.auth_tokens USING btree (user_id, purpose) WHERE (used_at IS NULL);


--
-- Name: blocks_blocked; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX blocks_blocked ON public.blocks USING btree (blocked_id);


--
-- Name: collection_collaborators_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX collection_collaborators_user ON public.collection_collaborators USING btree (user_id);


--
-- Name: collection_follows_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX collection_follows_user ON public.collection_follows USING btree (user_id, created_at DESC);


--
-- Name: collection_items_film; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX collection_items_film ON public.collection_items USING btree (film_id);


--
-- Name: collection_items_order; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX collection_items_order ON public.collection_items USING btree (collection_id, "position");


--
-- Name: collections_owner; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX collections_owner ON public.collections USING btree (owner_id, updated_at DESC) WHERE (deleted_at IS NULL);


--
-- Name: collections_public; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX collections_public ON public.collections USING btree (updated_at DESC) WHERE ((deleted_at IS NULL) AND (visibility = 'public'::public.collection_visibility));


--
-- Name: comments_collection; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX comments_collection ON public.comments USING btree (collection_id, created_at) WHERE (deleted_at IS NULL);


--
-- Name: comments_record; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX comments_record ON public.comments USING btree (record_id, created_at) WHERE (deleted_at IS NULL);


--
-- Name: film_credits_film; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX film_credits_film ON public.film_credits USING btree (film_id, credit_type, sort_order);


--
-- Name: film_credits_person; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX film_credits_person ON public.film_credits USING btree (person_id, credit_type);


--
-- Name: film_genres_genre; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX film_genres_genre ON public.film_genres USING btree (genre_id);


--
-- Name: films_popularity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX films_popularity ON public.films USING btree (popularity_score DESC);


--
-- Name: films_reything; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX films_reything ON public.films USING btree (reything_avg DESC NULLS LAST) WHERE (reything_count >= 10);


--
-- Name: films_stale; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX films_stale ON public.films USING btree (synced_at NULLS FIRST);


--
-- Name: films_title_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX films_title_trgm ON public.films USING gin (title public.gin_trgm_ops);


--
-- Name: films_year; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX films_year ON public.films USING btree (release_year DESC NULLS LAST);


--
-- Name: follows_followee; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX follows_followee ON public.follows USING btree (followee_id, created_at DESC);


--
-- Name: notifications_inbox; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notifications_inbox ON public.notifications USING btree (user_id, created_at DESC);


--
-- Name: notifications_unread; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX notifications_unread ON public.notifications USING btree (user_id) WHERE (read_at IS NULL);


--
-- Name: people_name_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX people_name_trgm ON public.people USING gin (name public.gin_trgm_ops);


--
-- Name: record_likes_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX record_likes_user ON public.record_likes USING btree (user_id, created_at DESC);


--
-- Name: records_archive; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX records_archive ON public.records USING btree (user_id, watched_on DESC, created_at DESC) WHERE (deleted_at IS NULL);


--
-- Name: records_feed; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX records_feed ON public.records USING btree (user_id, created_at DESC) WHERE (deleted_at IS NULL);


--
-- Name: records_film; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX records_film ON public.records USING btree (film_id, created_at DESC) WHERE (deleted_at IS NULL);


--
-- Name: records_popular; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX records_popular ON public.records USING btree (like_count DESC, created_at DESC) WHERE ((deleted_at IS NULL) AND (review_text IS NOT NULL));


--
-- Name: records_reviews; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX records_reviews ON public.records USING btree (film_id, like_count DESC, created_at DESC) WHERE ((deleted_at IS NULL) AND (review_text IS NOT NULL));


--
-- Name: records_year; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX records_year ON public.records USING btree (user_id, watched_on) WHERE (deleted_at IS NULL);


--
-- Name: reports_queue; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX reports_queue ON public.reports USING btree (status, created_at) WHERE (status = ANY (ARRAY['open'::public.report_status, 'reviewing'::public.report_status]));


--
-- Name: sessions_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sessions_user ON public.sessions USING btree (user_id) WHERE (revoked_at IS NULL);


--
-- Name: user_films_by_film; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_films_by_film ON public.user_films USING btree (film_id) WHERE is_watched;


--
-- Name: user_films_library; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_films_library ON public.user_films USING btree (user_id, created_at DESC) WHERE is_watched;


--
-- Name: user_films_rated; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_films_rated ON public.user_films USING btree (film_id, rating_half) WHERE (rating_half IS NOT NULL);


--
-- Name: user_films_watchlist; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX user_films_watchlist ON public.user_films USING btree (user_id, watchlist_added_at DESC) WHERE in_watchlist;


--
-- Name: users_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX users_active ON public.users USING btree (created_at DESC) WHERE (deleted_at IS NULL);


--
-- Name: users_username_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX users_username_trgm ON public.users USING gin (username public.gin_trgm_ops);


--
-- Name: collection_collaborators collaborator_cap; Type: TRIGGER; Schema: public; Owner: -
--

CREATE CONSTRAINT TRIGGER collaborator_cap AFTER INSERT ON public.collection_collaborators DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.enforce_collaborator_cap();


--
-- Name: api_keys api_keys_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.api_keys
    ADD CONSTRAINT api_keys_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: auth_tokens auth_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auth_tokens
    ADD CONSTRAINT auth_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: blocks blocks_blocked_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blocks
    ADD CONSTRAINT blocks_blocked_id_fkey FOREIGN KEY (blocked_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: blocks blocks_blocker_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.blocks
    ADD CONSTRAINT blocks_blocker_id_fkey FOREIGN KEY (blocker_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: collection_collaborators collection_collaborators_collection_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collection_collaborators
    ADD CONSTRAINT collection_collaborators_collection_id_fkey FOREIGN KEY (collection_id) REFERENCES public.collections(id) ON DELETE CASCADE;


--
-- Name: collection_collaborators collection_collaborators_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collection_collaborators
    ADD CONSTRAINT collection_collaborators_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: collection_follows collection_follows_collection_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collection_follows
    ADD CONSTRAINT collection_follows_collection_id_fkey FOREIGN KEY (collection_id) REFERENCES public.collections(id) ON DELETE CASCADE;


--
-- Name: collection_follows collection_follows_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collection_follows
    ADD CONSTRAINT collection_follows_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: collection_items collection_items_added_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collection_items
    ADD CONSTRAINT collection_items_added_by_fkey FOREIGN KEY (added_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: collection_items collection_items_collection_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collection_items
    ADD CONSTRAINT collection_items_collection_id_fkey FOREIGN KEY (collection_id) REFERENCES public.collections(id) ON DELETE CASCADE;


--
-- Name: collection_items collection_items_film_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collection_items
    ADD CONSTRAINT collection_items_film_id_fkey FOREIGN KEY (film_id) REFERENCES public.films(id) ON DELETE CASCADE;


--
-- Name: collections collections_owner_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.collections
    ADD CONSTRAINT collections_owner_id_fkey FOREIGN KEY (owner_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: comments comments_author_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comments
    ADD CONSTRAINT comments_author_id_fkey FOREIGN KEY (author_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: comments comments_collection_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comments
    ADD CONSTRAINT comments_collection_id_fkey FOREIGN KEY (collection_id) REFERENCES public.collections(id) ON DELETE CASCADE;


--
-- Name: comments comments_record_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.comments
    ADD CONSTRAINT comments_record_id_fkey FOREIGN KEY (record_id) REFERENCES public.records(id) ON DELETE CASCADE;


--
-- Name: film_credits film_credits_film_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.film_credits
    ADD CONSTRAINT film_credits_film_id_fkey FOREIGN KEY (film_id) REFERENCES public.films(id) ON DELETE CASCADE;


--
-- Name: film_credits film_credits_person_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.film_credits
    ADD CONSTRAINT film_credits_person_id_fkey FOREIGN KEY (person_id) REFERENCES public.people(id) ON DELETE CASCADE;


--
-- Name: film_genres film_genres_film_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.film_genres
    ADD CONSTRAINT film_genres_film_id_fkey FOREIGN KEY (film_id) REFERENCES public.films(id) ON DELETE CASCADE;


--
-- Name: film_genres film_genres_genre_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.film_genres
    ADD CONSTRAINT film_genres_genre_id_fkey FOREIGN KEY (genre_id) REFERENCES public.genres(id) ON DELETE CASCADE;


--
-- Name: film_similar film_similar_film_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.film_similar
    ADD CONSTRAINT film_similar_film_id_fkey FOREIGN KEY (film_id) REFERENCES public.films(id) ON DELETE CASCADE;


--
-- Name: film_similar film_similar_similar_film_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.film_similar
    ADD CONSTRAINT film_similar_similar_film_id_fkey FOREIGN KEY (similar_film_id) REFERENCES public.films(id) ON DELETE CASCADE;


--
-- Name: follows follows_followee_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.follows
    ADD CONSTRAINT follows_followee_id_fkey FOREIGN KEY (followee_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: follows follows_follower_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.follows
    ADD CONSTRAINT follows_follower_id_fkey FOREIGN KEY (follower_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_actor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: notifications notifications_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notifications
    ADD CONSTRAINT notifications_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: record_likes record_likes_record_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.record_likes
    ADD CONSTRAINT record_likes_record_id_fkey FOREIGN KEY (record_id) REFERENCES public.records(id) ON DELETE CASCADE;


--
-- Name: record_likes record_likes_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.record_likes
    ADD CONSTRAINT record_likes_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: records records_film_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.records
    ADD CONSTRAINT records_film_id_fkey FOREIGN KEY (film_id) REFERENCES public.films(id) ON DELETE CASCADE;


--
-- Name: records records_user_film_fk; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.records
    ADD CONSTRAINT records_user_film_fk FOREIGN KEY (user_id, film_id) REFERENCES public.user_films(user_id, film_id) ON DELETE CASCADE;


--
-- Name: records records_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.records
    ADD CONSTRAINT records_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: reports reports_reporter_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reports
    ADD CONSTRAINT reports_reporter_id_fkey FOREIGN KEY (reporter_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: reports reports_resolved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reports
    ADD CONSTRAINT reports_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: sessions sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: spotlight_films spotlight_films_film_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spotlight_films
    ADD CONSTRAINT spotlight_films_film_id_fkey FOREIGN KEY (film_id) REFERENCES public.films(id) ON DELETE CASCADE;


--
-- Name: spotlight_films spotlight_films_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.spotlight_films
    ADD CONSTRAINT spotlight_films_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: user_films user_films_film_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_films
    ADD CONSTRAINT user_films_film_id_fkey FOREIGN KEY (film_id) REFERENCES public.films(id) ON DELETE CASCADE;


--
-- Name: user_films user_films_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_films
    ADD CONSTRAINT user_films_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict HbiZfnDIfEhO1Dg9sZpnjZih8ZbFDViL2Zwha2puM5LkwVLLaVdPccn4aXJ6GXO

