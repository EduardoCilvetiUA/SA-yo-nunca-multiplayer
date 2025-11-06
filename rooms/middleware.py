import redis
import time
from django.conf import settings
from django.http import JsonResponse


class RateLimitMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response
        redis_url = settings.REDIS_URL
        self.redis_client = redis.from_url(redis_url)
        self.requests_limit = settings.RATE_LIMIT_REQUESTS
        self.window_seconds = settings.RATE_LIMIT_WINDOW

    def __call__(self, request):
        # Get client IP
        x_forwarded_for = request.META.get('HTTP_X_FORWARDED_FOR')
        if x_forwarded_for:
            ip = x_forwarded_for.split(',')[0]
        else:
            ip = request.META.get('REMOTE_ADDR')

        # Create rate limit key
        key = f'rate_limit:{ip}'
        current_time = int(time.time())
        window_key = f'{key}:{current_time // self.window_seconds}'

        try:
            # Increment counter
            pipe = self.redis_client.pipeline()
            pipe.incr(window_key)
            pipe.expire(window_key, self.window_seconds)
            result = pipe.execute()

            request_count = result[0]

            # Check if rate limit exceeded
            if request_count > self.requests_limit:
                return JsonResponse({
                    'error': 'Rate limit exceeded',
                    'retry_after': self.window_seconds
                }, status=429)

        except redis.RedisError:
            # If Redis is down, allow the request
            pass

        response = self.get_response(request)
        return response
