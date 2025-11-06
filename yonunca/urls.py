from django.contrib import admin
from django.urls import path, include
from django.views.generic import TemplateView
from django.conf import settings
from django.conf.urls.static import static

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/rooms/', include('rooms.urls')),
    path('api/auth/', include('auth_app.urls')),
    path('api/game/', include('game_engine.urls')),
    path('', TemplateView.as_view(template_name='index.html'), name='index'),
    path('room/<str:room_code>/', TemplateView.as_view(template_name='room.html'), name='room'),
]

# Serve static files in development
if settings.DEBUG:
    urlpatterns += static(settings.STATIC_URL, document_root=settings.STATICFILES_DIRS[0])
