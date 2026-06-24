<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>Data request verification</title>
</head>
<body style="font-family: system-ui, sans-serif; line-height: 1.5; color: #1e293b;">
    <h2>
        @if($type === 'access')
            Your data access request
        @else
            Your data deletion request
        @endif
    </h2>

    <p>Hi,</p>

    <p>
        We received a request to
        @if($type === 'access')
            access your data
        @else
            delete your account and data
        @endif
        from {{ $workspace->name }}.
    </p>

    <p>If this was you, click the link below to verify your request:</p>

    <p>
        <a href="{{ $link }}" style="display:inline-block;padding:10px 16px;background:#2563eb;color:#fff;text-decoration:none;border-radius:6px;">
            @if($type === 'access')
                Verify access request
            @else
                Verify deletion request
            @endif
        </a>
    </p>

    <p style="color:#64748b;font-size:12px;">
        This link expires in 30 days. If you did not make this request, you can ignore this email.
    </p>
</body>
</html>
