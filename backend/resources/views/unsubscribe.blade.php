<!DOCTYPE html>
<html lang="en">

<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Unsubscribed</title>
    <style>
        body {
            font-family: system-ui, sans-serif;
            background: #f3f4f6;
            margin: 0;
            min-height: 100vh;
            display: flex;
            align-items: center;
            justify-content: center;
        }

        .card {
            background: #fff;
            border-radius: 12px;
            padding: 40px;
            max-width: 420px;
            text-align: center;
            box-shadow: 0 4px 24px rgba(0, 0, 0, .08);
        }

        h1 {
            font-size: 22px;
            margin: 0 0 12px;
            color: #111827;
        }

        p {
            color: #6b7280;
            line-height: 1.6;
            margin: 0;
        }
    </style>
</head>

<body>
    <div class="card">
        <h1>You’re unsubscribed</h1>
        <p><strong>{{ $email }}</strong> will no longer receive emails from the campaign
            <em>{{ $campaign }}</em>.</p>
    </div>
</body>

</html>
