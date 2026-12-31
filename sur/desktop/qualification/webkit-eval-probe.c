/* Disposable hosted runner only. Never compile into or package the product.
 * Observe the actual WebKitGTK view and evaluate synthetic attack/QA scripts
 * through its standard API. No request/ACL/IPC implementation is replaced.
 */
#define _GNU_SOURCE
#include <dlfcn.h>
#include <stdbool.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <limits.h>
#include <sys/stat.h>
#include <webkit2/webkit2.h>
static WebKitWebView *view;
static char command_path[PATH_MAX], result_path[PATH_MAX], temp_path[PATH_MAX];
static int running;
static void result(const char *json) {
 FILE *out=fopen(temp_path,"w");
 if(!out)return;
 fprintf(out,"%s",json); fclose(out);
 rename(temp_path,result_path);
}
static void complete(GObject *obj,GAsyncResult *res,gpointer unused) {
 typedef JSCValue *(*Finish)(WebKitWebView*,GAsyncResult*,GError**);
 typedef char *(*ToJson)(JSCValue*,unsigned);
 Finish finish=(Finish)dlsym(RTLD_NEXT,"webkit_web_view_call_async_javascript_function_finish");
 ToJson json=(ToJson)dlsym(RTLD_NEXT,"jsc_value_to_json");
 void (*free_mem)(gpointer)=(void*)dlsym(RTLD_NEXT,"g_free");
 void (*unref)(gpointer)=(void*)dlsym(RTLD_NEXT,"g_object_unref");
 void (*free_error)(GError*)=(void*)dlsym(RTLD_NEXT,"g_error_free");
 GError *error=NULL;JSCValue *value=finish((WebKitWebView*)obj,res,&error);
 if(value){char *body=json(value,0);result(body?body:"null");if(body)free_mem(body);unref(value);}
 else {result("{\"evaluationFailed\":true}");if(error)free_error(error);}
 running=0;
}
static gboolean poll_command(gpointer unused) {
 if(!view||running)return G_SOURCE_CONTINUE;
 FILE *in=fopen(command_path,"r");if(!in)return G_SOURCE_CONTINUE;
 struct stat st;if(fstat(fileno(in),&st)||st.st_size<=0||st.st_size>65536){fclose(in);unlink(command_path);result("{\"invalidFixture\":true}");return G_SOURCE_CONTINUE;}
 char script[65537];size_t n=fread(script,1,st.st_size,in);fclose(in);unlink(command_path);script[n]=0;
 if(n!=(size_t)st.st_size){result("{\"invalidFixture\":true}");return G_SOURCE_CONTINUE;}
 typedef void (*Call)(WebKitWebView*,const gchar*,gssize,GVariant*,const gchar*,const gchar*,GCancellable*,GAsyncReadyCallback,gpointer);
 Call call=(Call)dlsym(RTLD_NEXT,"webkit_web_view_call_async_javascript_function");
 if(!call){result("{\"unavailable\":true}");return G_SOURCE_CONTINUE;}
 running=1;call(view,script,n,NULL,NULL,NULL,NULL,complete,NULL);
 return G_SOURCE_CONTINUE;
}
void webkit_web_view_load_uri(WebKitWebView *current,const gchar *uri) {
 void (*load)(WebKitWebView*,const gchar*)=(void*)dlsym(RTLD_NEXT,"webkit_web_view_load_uri");
 const char *root=getenv("METABOLIC_DISPOSABLE_WEBKIT_PROBE");
 char exe[PATH_MAX];ssize_t length=readlink("/proc/self/exe",exe,sizeof(exe)-1);if(length>=0)exe[length]=0;const bool app_binary=length>0&&strlen(exe)>=14&&!strcmp(exe+strlen(exe)-14,"/metabolic-sur");
 if(app_binary&&!view&&root&&root[0]=='/'&&strstr(root,"runner")&&uri&&(!strncmp(uri,"tauri://localhost",17)||!strcmp(uri,"sur://localhost/index.html"))&&strlen(root)<PATH_MAX-32){
  struct stat st;if(!stat(root,&st)&&S_ISDIR(st.st_mode)&&(st.st_mode&0777)==0700&&st.st_uid==geteuid()){
   snprintf(command_path,sizeof(command_path),"%s/command.js",root);
   snprintf(result_path,sizeof(result_path),"%s/result.json",root);
   snprintf(temp_path,sizeof(temp_path),"%s/.result.tmp",root);
   view=current;
   guint (*timer)(guint,GSourceFunc,gpointer)=(void*)dlsym(RTLD_NEXT,"g_timeout_add");
   if(timer)timer(100,poll_command,NULL);
  }
 }
 load(current,uri);
}
