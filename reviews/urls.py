from django.urls import path

from . import views


app_name = "reviews"

urlpatterns = [
    path("", views.index, name="index"),
    path("api/generate-review-stream/", views.generate_review_stream, name="generate_review_stream"),
]
