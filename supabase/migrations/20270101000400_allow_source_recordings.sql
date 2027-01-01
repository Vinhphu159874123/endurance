-- Approved members can also play the Listening recordings kept beside the source books.
update storage.buckets set allowed_mime_types = array['application/pdf', 'text/plain', 'audio/mp4']
where id = 'study-source-books';
