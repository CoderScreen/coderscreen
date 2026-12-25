# R2 buckets the API Worker binds (apps/api/wrangler.jsonc). Not here:
# coderscreen-terraform-state, which holds this state and is made by hand, and
# coderscreen-whiteboard, the old tldraw whiteboard's bucket (the whiteboard
# lives in the room's Yjs doc since #79).

locals {
  day_seconds = 24 * 60 * 60

  # Every bucket gets this rule by default when it's created in the dashboard.
  # A lifecycle resource replaces all of a bucket's rules, so it's restated here.
  abort_multipart_rule = {
    id         = "abort-incomplete-multipart-uploads"
    enabled    = true
    conditions = { prefix = "" }
    abort_multipart_uploads_transition = {
      condition = { type = "Age", max_age = 7 * local.day_seconds }
    }
  }
}

# Question images and other uploads (ASSETS_BUCKET).
resource "cloudflare_r2_bucket" "assets" {
  account_id = var.account_id
  name       = "coderscreen-assets"
}

import {
  to = cloudflare_r2_bucket.assets
  id = "${var.account_id}/coderscreen-assets/default"
}

resource "cloudflare_r2_bucket" "assets_staging" {
  account_id = var.account_id
  name       = "coderscreen-assets-staging"
}

# Session recording segments and indexes (RECORDINGS_BUCKET). Recordings are
# deleted by the API when they expire or their room or attempt is deleted;
# the 3-year rule is a backstop in case that job ever stops running.
locals {
  recording_buckets = {
    production = "coderscreen-recordings"
    staging    = "coderscreen-recordings-staging"
  }
}

resource "cloudflare_r2_bucket" "recordings" {
  for_each   = local.recording_buckets
  account_id = var.account_id
  name       = each.value
}

resource "cloudflare_r2_bucket_lifecycle" "recordings" {
  for_each    = local.recording_buckets
  account_id  = var.account_id
  bucket_name = cloudflare_r2_bucket.recordings[each.key].name

  rules = [
    local.abort_multipart_rule,
    {
      id         = "expire-recordings-after-3-years"
      enabled    = true
      conditions = { prefix = "recordings/" }
      delete_objects_transition = {
        condition = { type = "Age", max_age = 3 * 365 * local.day_seconds }
      }
    },
  ]
}
