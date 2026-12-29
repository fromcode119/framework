/* A guest whose first thread ends while another keeps 60 MB and moves a directory to and fro. */
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>

static void *go_on(void *unused) {
    /* Volatile: the compiler leaves out memory nobody reads. */
    volatile char *kept = malloc(60 << 20);
    for (size_t at = 0; at < 60 << 20; at += 4096) kept[at] = 1;
    for (;;) {
        rename("a/d", "b/d");
        rename("b/d", "a/d");
    }
    return unused;
}

int main(void) {
    pthread_t thread;
    pthread_create(&thread, NULL, go_on, NULL);
    pthread_exit(NULL);
}
