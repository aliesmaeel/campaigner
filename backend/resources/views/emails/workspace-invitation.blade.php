<!DOCTYPE html>
<html>
<head>
    <meta charset="utf-8">
    <title>Workspace invitation</title>
</head>
<body style="font-family: system-ui, sans-serif; line-height: 1.5; color: #1e293b;">
    <h2>You&rsquo;re invited to join {{ $workspaceName }}</h2>

    <p>Hi,</p>

    <p>
        {{ $inviterName }} invited you to collaborate on <strong>{{ $workspaceName }}</strong>
        as a <strong>{{ $role }}</strong>.
    </p>

    <p>Click below to accept the invitation. You&rsquo;ll need to sign in with <strong>{{ $inviteeEmail }}</strong>.</p>

    <p>
        <a href="{{ $acceptUrl }}" style="display:inline-block;padding:10px 16px;background:#2563eb;color:#fff;text-decoration:none;border-radius:6px;">
            Accept invitation
        </a>
    </p>

    <p style="color:#64748b;font-size:12px;">
        This invitation expires on {{ $expiresAt }}. If you weren&rsquo;t expecting this, you can ignore this email.
    </p>
</body>
</html>
