-- =========================================================================
-- VidyaCore Migration: Photo / Screenshot Question Support
-- Safe to run multiple times (idempotent) in Supabase SQL Editor!
-- =========================================================================

ALTER TABLE "Question" ADD COLUMN IF NOT EXISTS "imageUrl" TEXT;
