# infra

Terraform for CoderScreen's long-lived Cloudflare resources: queues
(`queues.tf`) and R2 buckets with their lifecycle rules (`r2.tf`), and over
time Hyperdrive, DNS and the like. Code deploys stay with
wrangler / Workers Builds; `apps/api/wrangler.jsonc` refers to these resources
by name.

State is in the R2 bucket `coderscreen-terraform-state`. It can contain
secrets (for example the Hyperdrive connection string once that's imported),
so keep the bucket private and never commit state.

## Changing infrastructure

Terraform runs locally, not in CI. Log in to Infisical once
(`infisical login`), then from the repo root:

```bash
pnpm infra:init   # first time, or after changing providers
pnpm infra:plan   # see what would change
pnpm infra:apply  # shows the plan again and asks before changing anything
```

These wrap `infisical run`, which loads the credentials below straight into
the Terraform process. Nothing is written to disk.

Apply **before** merging code that depends on a new resource. A Worker deploy
fails if a binding points at a queue or bucket that doesn't exist yet.

State is locked in R2 while a plan or apply runs, so two runs can't change
things at the same time.

## Bringing in existing resources

Resources created by hand (or by wrangler) must be imported, not recreated.
Add the resource block plus an `import` block, run `terraform plan`, and only
apply once the plan shows no changes to it:

```hcl
import {
  to = cloudflare_r2_bucket.assets
  id = "..." # format is in the "Import" section of each resource's provider docs
}
```

## Credentials

Terraform needs three credentials, all in the Infisical project `coderscreen-infra`, environment
`prod`, kept apart from the app's secrets in `coderscreen-api`.

| Secret | What it is |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | Cloudflare API token for the resources Terraform manages: `Account > Queues > Edit` and `Account > Workers R2 Storage > Edit`. Add permissions as more resources move in. |
| `AWS_ACCESS_KEY_ID` | R2 API token (Object Read & Write on `coderscreen-terraform-state` only), access key ID. |
| `AWS_SECRET_ACCESS_KEY` | Same R2 token, secret access key. |

To rotate a credential, create the new token in Cloudflare, replace the value
in Infisical, then revoke the old token.

## Production migrations

`pnpm db:migrate:prod` runs the Drizzle migrations against production, reading
`DATABASE_URL` from `coderscreen-api` / `prod` in Infisical (the same value the
API Worker gets through the Infisical sync), so a stale local `.env` doesn't
matter.
