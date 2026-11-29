# Final grading of finished assessment attempts (apps/api/src/jobs.ts).
# The API Worker is the producer and the consumer; that wiring stays in
# apps/api/wrangler.jsonc so it deploys with the code. Terraform only owns
# the queues themselves.

resource "cloudflare_queue" "final_grading" {
  account_id = var.account_id
  queue_name = "coderscreen-final-grading"
}

resource "cloudflare_queue" "final_grading_staging" {
  account_id = var.account_id
  queue_name = "coderscreen-final-grading-staging"
}
