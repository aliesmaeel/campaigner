# AWS IAM

The app authenticates as `arn:aws:iam::792780969497:user/emailcampainer`. That user can publish SES mail and manage the `ses-events` SNS topic. The inline policy `SwiftCampaignSesSqs` grants SQS access to the SES event queues.

## SES event queue

[`ses-sqs-policy.json`](ses-sqs-policy.json) is the policy attached to `emailcampainer`. To recreate the queues later, run:

```bash
cd backend
php artisan ses:provision-event-queue
```

That creates `swiftcampaign-ses-events` and `swiftcampaign-ses-events-dlq` in `us-east-1`, lets the SNS topic send to the queue, and subscribes the queue with raw message delivery off.

Put the printed URLs in production `backend/.env`:

```
SES_SQS_QUEUE_URL=...
SES_SQS_DLQ_URL=...
```

Leave those empty locally. `./start-project` does not start `ses:consume-events`.
